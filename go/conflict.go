package tinoleaf

// Optimistic concurrency tokens ("v1:<32-hex>") and transaction helpers (schema/v1 1.19).
// Signs canonical record state (DB columns + sorted belongs_to_many join keys) using a domain-separated
// HMAC-SHA256 key derived from APP_KEY, and verifies tokens in constant time.

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"sync"
	"time"

	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	recordVersionDomainLabel = "tinoleaf:record-version:v1"
	versionSnapshotCapacity  = 512
)

var fallbackVersionSecret = sync.OnceValue(func() []byte {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		panic("tinoleaf: OS CSPRNG failed while generating record-version fallback key: " + err.Error())
	}
	return buf
})

type versionSnapshotEntry struct {
	lookupKey string
	digests   map[string][8]byte
}

var (
	versionSnapshotMu   sync.Mutex
	versionSnapshotRing []versionSnapshotEntry
)

// conflictAbortError rolls back db.Transaction and converts into HTTP 409 RecordConflictError at the boundary.
type conflictAbortError struct {
	err schema.RecordConflictError
}

func (e *conflictAbortError) Error() string { return e.err.Message }

func respondOrFail(err error, okBody any) *web.Response {
	if err != nil {
		var conflict *conflictAbortError
		if errors.As(err, &conflict) {
			return web.JSON(conflict.err).WithStatus(http.StatusConflict)
		}
		return failOrOptionsError(err)
	}
	return web.JSON(okBody)
}

func isValidRecordVersion(token string) bool {
	if len(token) != 35 || token[:3] != "v1:" {
		return false
	}
	for i := 3; i < 35; i++ {
		b := token[i]
		if !((b >= '0' && b <= '9') || (b >= 'a' && b <= 'f')) {
			return false
		}
	}
	return true
}

func versionsMatch(expected, current string) bool {
	return isValidRecordVersion(expected) &&
		isValidRecordVersion(current) &&
		subtle.ConstantTimeCompare([]byte(expected), []byte(current)) == 1
}

// extractExpectedVersion removes keyName from raw and validates it matches RecordVersion.
// Omitting keyName returns ("", false, nil) for soft API compatibility. Must run AFTER authorization (404/403).
func extractExpectedVersion(locale Locale, raw map[string]jsontext.Value, keyName string) (string, bool, error) {
	val, exists := raw[keyName]
	if !exists {
		return "", false, nil
	}
	delete(raw, keyName)
	return parseExpectedVersionRaw(locale, val, keyName)
}

func parseExpectedVersionRaw(locale Locale, val jsontext.Value, keyName string) (string, bool, error) {
	if len(val) == 0 {
		return "", false, nil
	}
	if val.Kind() == '"' {
		var token string
		if err := json.Unmarshal(val, &token); err == nil && isValidRecordVersion(token) {
			return token, true, nil
		}
	}
	return "", false, cellSingleFieldError(keyName, textInvalidExpectedVersion.in(locale))
}

func derivedRecordVersionKey(ctx context.Context) []byte {
	var secret []byte
	if cfg := config.From(ctx); cfg != nil && cfg.App.Key != "" {
		secret = []byte(cfg.App.Key)
	} else {
		secret = fallbackVersionSecret()
	}
	kdf := hmac.New(sha256.New, secret)
	kdf.Write([]byte(recordVersionDomainLabel))
	return kdf.Sum(nil)
}

type joinSlotSpec struct {
	slotKey      string
	fieldName    string
	relationName string
	joinIndex    []int
	targetKeyIdx []int
}

func (c *compiledResource[M, U]) collectJoinSlots() ([]joinSlotSpec, []string) {
	var slots []joinSlotSpec
	var relNames []string
	seenRel := map[string]bool{}
	if c.m.form != nil {
		for _, f := range c.m.form.fields {
			if f.joinIndex != nil && f.manyToMany != "" && f.relation != nil {
				slots = append(slots, joinSlotSpec{
					slotKey:      "f:" + f.name,
					fieldName:    f.name,
					relationName: f.manyToMany,
					joinIndex:    f.joinIndex,
					targetKeyIdx: f.relation.target.Key.Index,
				})
				if !seenRel[f.manyToMany] {
					seenRel[f.manyToMany] = true
					relNames = append(relNames, f.manyToMany)
				}
			}
		}
	}
	for _, rel := range c.m.relations {
		if rel.kind == schema.RelationKindBelongsToMany && rel.relationName != "" && rel.joinIndex != nil {
			slots = append(slots, joinSlotSpec{
				slotKey:      "r:" + rel.name,
				relationName: rel.relationName,
				joinIndex:    rel.joinIndex,
				targetKeyIdx: rel.target.Key.Index,
			})
			if !seenRel[rel.relationName] {
				seenRel[rel.relationName] = true
				relNames = append(relNames, rel.relationName)
			}
		}
	}
	return slots, relNames
}

func (c *compiledResource[M, U]) computeRecordVersion(ctx context.Context, panelID string, record *M) (string, error) {
	slots, relNames := c.collectJoinSlots()
	loaded := *record
	if len(relNames) > 0 {
		if err := model.Load(ctx, &loaded, relNames...); err != nil {
			return "", err
		}
	}
	return c.signLoadedModelVersion(ctx, panelID, &loaded, slots)
}

// computeRowVersions batch-computes Row._version for records using model.LoadMany (at most 1 query per M2M relation).
func (c *compiledResource[M, U]) computeRowVersions(ctx context.Context, panelID string, records []M) (map[string]string, error) {
	if len(records) == 0 {
		return nil, nil
	}
	slots, relNames := c.collectJoinSlots()
	cloned := slices.Clone(records)
	if len(relNames) > 0 {
		if err := model.LoadMany(ctx, cloned, relNames...); err != nil {
			return nil, err
		}
	}
	out := make(map[string]string, len(cloned))
	for i := range cloned {
		v := reflect.ValueOf(&cloned[i]).Elem()
		recKey := keyText(v.FieldByIndex(c.m.model.Key.Index))
		ver, err := c.signLoadedModelVersion(ctx, panelID, &cloned[i], slots)
		if err != nil {
			return nil, err
		}
		out[recKey] = ver
	}
	return out, nil
}

func (c *compiledResource[M, U]) signLoadedModelVersion(ctx context.Context, panelID string, loaded *M, slots []joinSlotSpec) (string, error) {
	v := reflect.ValueOf(loaded).Elem()
	recKey := keyText(v.FieldByIndex(c.m.model.Key.Index))
	modelCols := canonicalModelColumns(v, c.m.model.Type)

	joinsMap := make(map[string][]string, len(slots))
	fieldJoins := make(map[string][]string)
	for _, slot := range slots {
		keys := extractLoadedJoinKeys(v, slot.joinIndex, slot.targetKeyIdx)
		joinsMap[slot.slotKey] = keys
		if slot.fieldName != "" {
			fieldJoins[slot.fieldName] = keys
		}
	}

	payload := map[string]any{
		"j": joinsMap,
		"k": recKey,
		"m": modelCols,
		"p": panelID,
		"r": c.m.slug,
	}
	canonical, err := json.Marshal(payload, json.Deterministic(true))
	if err != nil {
		return "", err
	}
	derivedKey := derivedRecordVersionKey(ctx)
	mac := hmac.New(sha256.New, derivedKey)
	mac.Write(canonical)
	sum := mac.Sum(nil)
	version := "v1:" + hex.EncodeToString(sum[:16])

	if c.m.form != nil {
		digests := computeGoFieldDigests(derivedKey, v, c.m.form.fields, fieldJoins)
		recordVersionSnapshot(panelID, c.m.slug, recKey, version, digests)
	}
	return version, nil
}

func extractLoadedJoinKeys(v reflect.Value, joinIndex, targetKeyIdx []int) []string {
	list := v.FieldByIndex(joinIndex)
	keys := make([]string, 0, list.Len())
	for i := range list.Len() {
		item := reflect.Indirect(list.Index(i))
		keys = append(keys, keyText(item.FieldByIndex(targetKeyIdx)))
	}
	slices.Sort(keys)
	return slices.Compact(keys)
}

func canonicalModelColumns(v reflect.Value, modelType reflect.Type) map[string]any {
	fields := db.Fields(modelType)
	out := make(map[string]any, len(fields))
	for _, df := range fields {
		fv := v.FieldByIndex(df.Index)
		out[df.Column] = canonicalColumnValue(fv)
	}
	return out
}

func canonicalColumnValue(fv reflect.Value) any {
	if !fv.IsValid() {
		return nil
	}
	if fv.Kind() == reflect.Pointer {
		if fv.IsNil() {
			return nil
		}
		fv = fv.Elem()
	}
	if t, ok := fv.Interface().(time.Time); ok {
		return strconv.FormatInt(t.UTC().UnixMicro(), 10)
	}
	raw, err := json.Marshal(fv.Interface(), json.Deterministic(true))
	if err != nil {
		return nil
	}
	var parsed any
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return string(raw)
	}
	return parsed
}

func computeGoFieldDigests(derivedKey []byte, v reflect.Value, fields []compiledField, fieldJoins map[string][]string) map[string][8]byte {
	out := make(map[string][8]byte, len(fields))
	for _, f := range fields {
		var fv schema.FieldValue
		if f.joinIndex != nil {
			fv = schema.Strings(fieldJoins[f.name])
		} else if f.jsonField {
			fv = formatJSONFieldForRead(v.FieldByIndex(f.source.Index)).FieldValue()
		} else if f.repeater != nil {
			fv = readRepeaterFieldValue(v.FieldByIndex(f.source.Index))
		} else {
			fv = fieldValue(v.FieldByIndex(f.source.Index))
			if sc, ok := fv.AsScalar(); ok {
				if _, isSelect := f.node.(schema.SelectField); isSelect && !sc.IsNull() {
					fv = schema.String(scalarText(sc)).FieldValue()
				}
			}
		}
		raw, _ := json.Marshal(fv, json.Deterministic(true))
		mac := hmac.New(sha256.New, derivedKey)
		mac.Write([]byte(f.name))
		mac.Write([]byte{0})
		mac.Write(raw)
		var tag [8]byte
		copy(tag[:], mac.Sum(nil)[:8])
		out[f.name] = tag
	}
	return out
}

func recordVersionSnapshot(panelID, slug, recKey, version string, digests map[string][8]byte) {
	lookup := panelID + "\x00" + slug + "\x00" + recKey + "\x00" + version
	versionSnapshotMu.Lock()
	defer versionSnapshotMu.Unlock()
	for i := range versionSnapshotRing {
		if versionSnapshotRing[i].lookupKey == lookup {
			return
		}
	}
	if len(versionSnapshotRing) >= versionSnapshotCapacity {
		versionSnapshotRing = versionSnapshotRing[1:]
	}
	versionSnapshotRing = append(versionSnapshotRing, versionSnapshotEntry{
		lookupKey: lookup,
		digests:   maps.Clone(digests),
	})
}

func lookupVersionSnapshot(panelID, slug, recKey, version string) (map[string][8]byte, bool) {
	lookup := panelID + "\x00" + slug + "\x00" + recKey + "\x00" + version
	versionSnapshotMu.Lock()
	defer versionSnapshotMu.Unlock()
	for i := len(versionSnapshotRing) - 1; i >= 0; i-- {
		if versionSnapshotRing[i].lookupKey == lookup {
			return maps.Clone(versionSnapshotRing[i].digests), true
		}
	}
	return nil, false
}
