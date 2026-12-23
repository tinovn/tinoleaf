package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/fold"
	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	// maxRulesBytes is the maximum UTF-8 byte length of ?rules= (schema/v1/http-contract.md §5).
	maxRulesBytes = 2048
	// maxRulesCount is the maximum number of rules in a FilterQuery.
	maxRulesCount = 10
	// maxRuleValueChars is the maximum Unicode rune length of any string rule value.
	maxRuleValueChars = 200
	// maxNextDays is the largest number of days of a next_days rule.
	maxNextDays = 3650
)

type ruleClause[M any] func(g *model.Builder[M]) *model.Builder[M]

func loadPanelLocation(tz string) (*time.Location, bool) {
	if tz == "" {
		return time.UTC, true
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return nil, false
	}
	return loc, true
}

func dayStartUTC(d civilDate, loc *time.Location) time.Time {
	return time.Date(d.year, time.Month(d.month), d.day, 0, 0, 0, 0, loc).UTC()
}

func dayEndUTC(d civilDate, loc *time.Location) time.Time {
	return time.Date(d.year, time.Month(d.month), d.day+1, 0, 0, 0, 0, loc).UTC()
}

func evaluateTableFilter[M any](
	builder *model.Builder[M],
	f compiledFilter,
	qualifiedCol string,
	loc *time.Location,
	raw string,
) (*model.Builder[M], bool) {
	if f.dateRange {
		return evaluateDateRangeFilter(builder, f, qualifiedCol, loc, raw)
	}
	if len(f.choices) > 0 && !slices.Contains(f.choices, raw) {
		return builder, false
	}
	value, ok := parseValue(f.source.Type, raw)
	if !ok {
		return builder, false
	}
	return builder.Where(qualifiedCol, "=", value), true
}

func evaluateDateRangeFilter[M any](
	builder *model.Builder[M],
	f compiledFilter,
	qualifiedCol string,
	loc *time.Location,
	raw string,
) (*model.Builder[M], bool) {
	if raw == "" || raw == ".." {
		return builder, true
	}
	left, right, hasSep := strings.Cut(raw, "..")
	if !hasSep {
		return builder, false
	}
	var (
		from    civilDate
		hasFrom bool
		to      civilDate
		hasTo   bool
	)
	if left != "" {
		var ok bool
		from, ok = parseISODateStrict(left)
		if !ok {
			return builder, false
		}
		hasFrom = true
	}
	if right != "" {
		var ok bool
		to, ok = parseISODateStrict(right)
		if !ok {
			return builder, false
		}
		hasTo = true
	}
	if hasFrom && hasTo && compareCivilDate(from, to) > 0 {
		return builder, false
	}
	if f.minDate != nil {
		if (hasFrom && compareCivilDate(from, *f.minDate) < 0) || (hasTo && compareCivilDate(to, *f.minDate) < 0) {
			return builder, false
		}
	}
	if f.maxDate != nil {
		if (hasFrom && compareCivilDate(from, *f.maxDate) > 0) || (hasTo && compareCivilDate(to, *f.maxDate) > 0) {
			return builder, false
		}
	}

	if isDate(f.source.Type) {
		if hasFrom {
			builder = builder.Where(qualifiedCol, ">=", from.format())
		}
		if hasTo {
			builder = builder.Where(qualifiedCol, "<=", to.format())
		}
		return builder, true
	}

	if loc == nil {
		return builder, false
	}
	if hasFrom {
		builder = builder.Where(qualifiedCol, ">=", dayStartUTC(from, loc))
	}
	if hasTo {
		builder = builder.Where(qualifiedCol, "<", dayEndUTC(to, loc))
	}
	return builder, true
}

func evaluateFilterRules[M any, U auth.Authenticatable](
	ctx context.Context,
	p *Panel[U],
	user *U,
	modelTable string,
	table *compiledTable,
	rulesValues []string,
	loc *time.Location,
	builder *model.Builder[M],
) (*model.Builder[M], bool, error) {
	if len(rulesValues) == 0 {
		return builder, true, nil
	}
	if len(rulesValues) > 1 {
		return builder, false, nil
	}
	raw := rulesValues[0]
	if strings.TrimSpace(raw) == "" {
		return builder, true, nil
	}
	if len(raw) > maxRulesBytes || len(table.advancedFilters) == 0 {
		return builder, false, nil
	}

	var parsed schema.FilterQuery
	if err := json.Unmarshal([]byte(raw), &parsed, json.RejectUnknownMembers(true)); err != nil {
		return builder, false, nil
	}
	if parsed.Match != schema.FilterMatchAll && parsed.Match != schema.FilterMatchAny {
		return builder, false, nil
	}
	if len(parsed.Rules) < 1 || len(parsed.Rules) > maxRulesCount {
		return builder, false, nil
	}

	clauses := make([]ruleClause[M], 0, len(parsed.Rules))
	for _, rule := range parsed.Rules {
		idx := slices.IndexFunc(table.advancedFilters, func(s compiledAdvancedFilter) bool {
			return s.schema.Name == rule.Field
		})
		if idx < 0 {
			return builder, false, nil
		}
		clause, ok, err := compileFilterRule[M, U](ctx, p, user, modelTable, table.advancedFilters[idx], rule, loc)
		if err != nil {
			return nil, false, err
		}
		if !ok {
			return builder, false, nil
		}
		clauses = append(clauses, clause)
	}

	// Security invariant: wrap the entire FilterQuery inside a single parenthesized WhereGroup so
	// match: "any" (OR) can NEVER widen Resource.Query(ctx, user) or bypass deleted_at scoping.
	grouped := builder.WhereGroup(func(outer *model.Builder[M]) *model.Builder[M] {
		if parsed.Match == schema.FilterMatchAll {
			for _, clause := range clauses {
				c := clause
				outer = outer.WhereGroup(c)
			}
			return outer
		}
		for i, clause := range clauses {
			c := clause
			if i == 0 {
				outer = outer.WhereGroup(c)
			} else {
				outer = outer.OrWhereGroup(c)
			}
		}
		return outer
	})
	return grouped, true, nil
}

func compileFilterRule[M any, U auth.Authenticatable](
	ctx context.Context,
	p *Panel[U],
	user *U,
	modelTable string,
	spec compiledAdvancedFilter,
	rule schema.FilterRule,
	loc *time.Location,
) (ruleClause[M], bool, error) {
	hasValue := !rule.Value.IsNull()
	hasValueTo := !rule.ValueTo.IsNull()

	switch rule.Op {
	case schema.FilterOpIsEmpty, schema.FilterOpIsNotEmpty, schema.FilterOpToday, schema.FilterOpPast, schema.FilterOpUpcoming:
		if hasValue || hasValueTo {
			return nil, false, nil
		}
	case schema.FilterOpBetween:
		if !hasValue || !hasValueTo {
			return nil, false, nil
		}
	default:
		if !hasValue || hasValueTo {
			return nil, false, nil
		}
	}

	qualifiedCol := modelTable + "." + spec.source.Name

	switch spec.schema.Kind {
	case schema.FilterFieldText:
		return compileTextFilterRule[M, U](ctx, p, user, modelTable, spec, qualifiedCol, rule)
	case schema.FilterFieldNumber:
		c, ok := compileNumberFilterRule[M](qualifiedCol, rule)
		return c, ok, nil
	case schema.FilterFieldMoney:
		c, ok := compileMoneyFilterRule[M](qualifiedCol, rule)
		return c, ok, nil
	case schema.FilterFieldDate:
		rule, ok := onFixedDates(ctx, rule, loc)
		if !ok {
			return nil, false, nil
		}
		c, ok := compileDateFilterRule[M](qualifiedCol, spec.isDate, loc, rule)
		return c, ok, nil
	case schema.FilterFieldSelect:
		c, ok := compileSelectFilterRule[M](spec, qualifiedCol, rule)
		return c, ok, nil
	case schema.FilterFieldBoolean:
		c, ok := compileBooleanFilterRule[M](qualifiedCol, rule)
		return c, ok, nil
	default:
		return nil, false, nil
	}
}

func compileTextFilterRule[M any, U auth.Authenticatable](
	ctx context.Context,
	p *Panel[U],
	user *U,
	modelTable string,
	spec compiledAdvancedFilter,
	qualifiedCol string,
	rule schema.FilterRule,
) (ruleClause[M], bool, error) {
	if spec.relation != nil {
		return compileBelongsToFilterRule[M, U](ctx, p, user, spec.relation, qualifiedCol, rule)
	}
	switch rule.Op {
	case schema.FilterOpIsEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedCol).OrWhere(qualifiedCol, "=", "")
		}, true, nil
	case schema.FilterOpIsNotEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNotNull(qualifiedCol).Where(qualifiedCol, "!=", "")
		}, true, nil
	case schema.FilterOpEq:
		text, ok := extractNonEmptyRuleString(rule.Value)
		if !ok {
			return nil, false, nil
		}
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.Where(qualifiedCol, "=", text)
		}, true, nil
	case schema.FilterOpNeq:
		text, ok := extractNonEmptyRuleString(rule.Value)
		if !ok {
			return nil, false, nil
		}
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedCol).OrWhere(qualifiedCol, "!=", text)
		}, true, nil
	case schema.FilterOpContains:
		text, ok := extractNonEmptyRuleString(rule.Value)
		if !ok || strings.TrimSpace(text) == "" {
			return nil, false, nil
		}
		dialect := db.From(ctx).Dialect()
		expr, err := searchedColumn(dialect, modelTable, spec.source.Name)
		if err != nil {
			return nil, false, err
		}
		pattern := fold.Contains(fold.Fold(strings.TrimSpace(text)))
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereRaw(expr, pattern)
		}, true, nil
	default:
		return nil, false, nil
	}
}

func compileBelongsToFilterRule[M any, U auth.Authenticatable](
	ctx context.Context,
	p *Panel[U],
	user *U,
	rel *compiledRelation,
	qualifiedFK string,
	rule schema.FilterRule,
) (ruleClause[M], bool, error) {
	target := p.resourceOf(rel.target.Type)
	if target == nil {
		return nil, false, nil
	}
	allowed, err := target.canViewAny(ctx, user)
	if err != nil {
		return nil, false, err
	}
	if !allowed {
		return nil, false, nil
	}

	switch rule.Op {
	case schema.FilterOpIsEmpty:
		liveIDs := target.scopedLiveIDs(ctx, user)
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedFK).OrWhereGroup(func(sg *model.Builder[M]) *model.Builder[M] {
				return sg.WhereNotIn(qualifiedFK, liveIDs)
			})
		}, true, nil
	case schema.FilterOpIsNotEmpty:
		liveIDs := target.scopedLiveIDs(ctx, user)
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereIn(qualifiedFK, liveIDs)
		}, true, nil
	case schema.FilterOpEq:
		text, ok := extractNonEmptyRuleString(rule.Value)
		if !ok {
			return nil, false, nil
		}
		eqIDs := target.scopedTitleEqIDs(ctx, user, rel.title, text)
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereIn(qualifiedFK, eqIDs)
		}, true, nil
	case schema.FilterOpNeq:
		text, ok := extractNonEmptyRuleString(rule.Value)
		if !ok {
			return nil, false, nil
		}
		eqIDs := target.scopedTitleEqIDs(ctx, user, rel.title, text)
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedFK).OrWhereGroup(func(sg *model.Builder[M]) *model.Builder[M] {
				return sg.WhereNotIn(qualifiedFK, eqIDs)
			})
		}, true, nil
	case schema.FilterOpContains:
		text, ok := extractNonEmptyRuleString(rule.Value)
		if !ok || strings.TrimSpace(text) == "" {
			return nil, false, nil
		}
		searchIDs, err := target.scopedSearchIDs(ctx, user, rel.title, text)
		if err != nil {
			return nil, false, err
		}
		if searchIDs == nil {
			return nil, false, nil
		}
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereIn(qualifiedFK, searchIDs)
		}, true, nil
	default:
		return nil, false, nil
	}
}

type numericBound struct {
	isInt bool
	intV  int64
	fltV  float64
}

func (n numericBound) asFloat() float64 {
	if n.isInt {
		return float64(n.intV)
	}
	return n.fltV
}

func (n numericBound) value() any {
	if n.isInt {
		return n.intV
	}
	return n.fltV
}

func (n numericBound) le(other numericBound) bool {
	if n.isInt && other.isInt {
		return n.intV <= other.intV
	}
	return n.asFloat() <= other.asFloat()
}

func compileNumberFilterRule[M any](qualifiedCol string, rule schema.FilterRule) (ruleClause[M], bool) {
	switch rule.Op {
	case schema.FilterOpIsEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedCol)
		}, true
	case schema.FilterOpIsNotEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNotNull(qualifiedCol)
		}, true
	case schema.FilterOpEq, schema.FilterOpNeq, schema.FilterOpGt, schema.FilterOpGte, schema.FilterOpLt, schema.FilterOpLte:
		bound, ok := parseNumericRuleBound(rule.Value)
		if !ok {
			return nil, false
		}
		return compareNumericClause[M](qualifiedCol, rule.Op, bound.value()), true
	case schema.FilterOpBetween:
		low, ok1 := parseNumericRuleBound(rule.Value)
		high, ok2 := parseNumericRuleBound(rule.ValueTo)
		if !ok1 || !ok2 || !low.le(high) {
			return nil, false
		}
		lv, hv := low.value(), high.value()
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.Where(qualifiedCol, ">=", lv).Where(qualifiedCol, "<=", hv)
		}, true
	default:
		return nil, false
	}
}

func compileMoneyFilterRule[M any](qualifiedCol string, rule schema.FilterRule) (ruleClause[M], bool) {
	switch rule.Op {
	case schema.FilterOpIsEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedCol)
		}, true
	case schema.FilterOpIsNotEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNotNull(qualifiedCol)
		}, true
	case schema.FilterOpEq, schema.FilterOpNeq, schema.FilterOpGt, schema.FilterOpGte, schema.FilterOpLt, schema.FilterOpLte:
		n, ok := parseInt64RuleScalar(rule.Value)
		if !ok {
			return nil, false
		}
		return compareNumericClause[M](qualifiedCol, rule.Op, n), true
	case schema.FilterOpBetween:
		low, ok1 := parseInt64RuleScalar(rule.Value)
		high, ok2 := parseInt64RuleScalar(rule.ValueTo)
		if !ok1 || !ok2 || low > high {
			return nil, false
		}
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.Where(qualifiedCol, ">=", low).Where(qualifiedCol, "<=", high)
		}, true
	default:
		return nil, false
	}
}

func compareNumericClause[M any](qualifiedCol string, op schema.FilterRuleOp, val any) ruleClause[M] {
	switch op {
	case schema.FilterOpEq:
		return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, "=", val) }
	case schema.FilterOpNeq:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedCol).OrWhere(qualifiedCol, "!=", val)
		}
	case schema.FilterOpGt:
		return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, ">", val) }
	case schema.FilterOpGte:
		return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, ">=", val) }
	case schema.FilterOpLt:
		return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, "<", val) }
	case schema.FilterOpLte:
		return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, "<=", val) }
	default:
		return func(g *model.Builder[M]) *model.Builder[M] { return g }
	}
}

// onFixedDates turns a rule relative to today into the same rule on fixed dates; other rules come back as
// they are. Today is the panel's, from the server's clock. ok is false when the number of days is invalid.
func onFixedDates(ctx context.Context, rule schema.FilterRule, loc *time.Location) (fixed schema.FilterRule, ok bool) {
	switch rule.Op {
	case schema.FilterOpToday, schema.FilterOpPast, schema.FilterOpUpcoming, schema.FilterOpNextDays:
	default:
		return rule, true
	}
	if loc == nil {
		return rule, false
	}
	now := date.Now(ctx).In(loc)
	today := civilDate{year: now.Year(), month: int(now.Month()), day: now.Day()}
	fixed = schema.FilterRule{Field: rule.Field, Value: schema.String(today.format())}
	switch rule.Op {
	case schema.FilterOpToday:
		fixed.Op = schema.FilterOpEq
	case schema.FilterOpPast:
		fixed.Op = schema.FilterOpLt
	case schema.FilterOpUpcoming:
		fixed.Op = schema.FilterOpGte
	default:
		days, valid := parseInt64RuleScalar(rule.Value)
		if !valid || days < 1 || days > maxNextDays {
			return rule, false
		}
		fixed.Op = schema.FilterOpBetween
		fixed.ValueTo = schema.String(today.addDays(int(days)).format())
	}
	return fixed, true
}

func compileDateFilterRule[M any](
	qualifiedCol string,
	pureDate bool,
	loc *time.Location,
	rule schema.FilterRule,
) (ruleClause[M], bool) {
	switch rule.Op {
	case schema.FilterOpIsEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedCol)
		}, true
	case schema.FilterOpIsNotEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNotNull(qualifiedCol)
		}, true
	case schema.FilterOpEq, schema.FilterOpNeq, schema.FilterOpGt, schema.FilterOpGte, schema.FilterOpLt, schema.FilterOpLte:
		d, ok := parseDateRuleScalar(rule.Value)
		if !ok {
			return nil, false
		}
		if pureDate {
			iso := d.format()
			return compareNumericClause[M](qualifiedCol, rule.Op, iso), true
		}
		if loc == nil {
			return nil, false
		}
		start := dayStartUTC(d, loc)
		end := dayEndUTC(d, loc)
		switch rule.Op {
		case schema.FilterOpEq:
			return func(g *model.Builder[M]) *model.Builder[M] {
				return g.Where(qualifiedCol, ">=", start).Where(qualifiedCol, "<", end)
			}, true
		case schema.FilterOpNeq:
			return func(g *model.Builder[M]) *model.Builder[M] {
				return g.WhereNull(qualifiedCol).OrWhere(qualifiedCol, "<", start).OrWhere(qualifiedCol, ">=", end)
			}, true
		case schema.FilterOpGt:
			return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, ">=", end) }, true
		case schema.FilterOpGte:
			return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, ">=", start) }, true
		case schema.FilterOpLt:
			return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, "<", start) }, true
		case schema.FilterOpLte:
			return func(g *model.Builder[M]) *model.Builder[M] { return g.Where(qualifiedCol, "<", end) }, true
		default:
			return nil, false
		}
	case schema.FilterOpBetween:
		low, ok1 := parseDateRuleScalar(rule.Value)
		high, ok2 := parseDateRuleScalar(rule.ValueTo)
		if !ok1 || !ok2 || compareCivilDate(low, high) > 0 {
			return nil, false
		}
		if pureDate {
			lowISO, highISO := low.format(), high.format()
			return func(g *model.Builder[M]) *model.Builder[M] {
				return g.Where(qualifiedCol, ">=", lowISO).Where(qualifiedCol, "<=", highISO)
			}, true
		}
		if loc == nil {
			return nil, false
		}
		start := dayStartUTC(low, loc)
		end := dayEndUTC(high, loc)
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.Where(qualifiedCol, ">=", start).Where(qualifiedCol, "<", end)
		}, true
	default:
		return nil, false
	}
}

func compileSelectFilterRule[M any](spec compiledAdvancedFilter, qualifiedCol string, rule schema.FilterRule) (ruleClause[M], bool) {
	switch rule.Op {
	case schema.FilterOpIsEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNull(qualifiedCol)
		}, true
	case schema.FilterOpIsNotEmpty:
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.WhereNotNull(qualifiedCol)
		}, true
	case schema.FilterOpEq, schema.FilterOpNeq:
		raw, ok := extractNonEmptyRuleString(rule.Value)
		if !ok {
			return nil, false
		}
		allowed := slices.ContainsFunc(spec.schema.Options, func(opt schema.Choice) bool {
			return opt.Value == raw
		})
		if !allowed {
			return nil, false
		}
		var bound any = raw
		if spec.source.Type != nil {
			parsed, ok := parseValue(spec.source.Type, raw)
			if !ok {
				return nil, false
			}
			bound = parsed
		}
		if rule.Op == schema.FilterOpNeq {
			return func(g *model.Builder[M]) *model.Builder[M] {
				return g.WhereNull(qualifiedCol).OrWhere(qualifiedCol, "!=", bound)
			}, true
		}
		return func(g *model.Builder[M]) *model.Builder[M] {
			return g.Where(qualifiedCol, "=", bound)
		}, true
	default:
		return nil, false
	}
}

func compileBooleanFilterRule[M any](qualifiedCol string, rule schema.FilterRule) (ruleClause[M], bool) {
	if rule.Op != schema.FilterOpEq {
		return nil, false
	}
	var flag bool
	switch rule.Value.Kind() {
	case 't':
		flag = true
	case 'f':
		flag = false
	case '"':
		s, ok := extractNonEmptyRuleString(rule.Value)
		if !ok || (s != "true" && s != "false") {
			return nil, false
		}
		flag = s == "true"
	default:
		return nil, false
	}
	return func(g *model.Builder[M]) *model.Builder[M] {
		return g.Where(qualifiedCol, "=", flag)
	}, true
}

func extractNonEmptyRuleString(s schema.Scalar) (string, bool) {
	if s.Kind() != '"' {
		return "", false
	}
	var text string
	if err := json.Unmarshal(s.Raw(), &text); err != nil {
		return "", false
	}
	if text == "" || utf8.RuneCountInString(text) > maxRuleValueChars {
		return "", false
	}
	return text, true
}

func parseDateRuleScalar(s schema.Scalar) (civilDate, bool) {
	text, ok := extractNonEmptyRuleString(s)
	if !ok {
		return civilDate{}, false
	}
	return parseISODateStrict(text)
}

func parseInt64RuleScalar(s schema.Scalar) (int64, bool) {
	switch s.Kind() {
	case '0':
		raw := string(s.Raw())
		if n, err := strconv.ParseInt(raw, 10, 64); err == nil {
			return n, true
		}
		f, err := strconv.ParseFloat(raw, 64)
		if err != nil || math.IsNaN(f) || math.IsInf(f, 0) || math.Trunc(f) != f || f < -9.0e15 || f > 9.0e15 {
			return 0, false
		}
		return int64(f), true
	case '"':
		text, ok := extractNonEmptyRuleString(s)
		if !ok {
			return 0, false
		}
		n, err := strconv.ParseInt(strings.TrimSpace(text), 10, 64)
		return n, err == nil
	default:
		return 0, false
	}
}

func parseNumericRuleBound(s schema.Scalar) (numericBound, bool) {
	switch s.Kind() {
	case '0':
		raw := string(s.Raw())
		if n, err := strconv.ParseInt(raw, 10, 64); err == nil {
			return numericBound{isInt: true, intV: n}, true
		}
		f, err := strconv.ParseFloat(raw, 64)
		if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
			return numericBound{}, false
		}
		if math.Trunc(f) == f && f >= -9.0e15 && f <= 9.0e15 {
			return numericBound{isInt: true, intV: int64(f)}, true
		}
		return numericBound{fltV: f}, true
	case '"':
		text, ok := extractNonEmptyRuleString(s)
		if !ok {
			return numericBound{}, false
		}
		trimmed := strings.TrimSpace(text)
		if trimmed == "" {
			return numericBound{}, false
		}
		if n, err := strconv.ParseInt(trimmed, 10, 64); err == nil {
			return numericBound{isInt: true, intV: n}, true
		}
		f, err := strconv.ParseFloat(trimmed, 64)
		if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
			return numericBound{}, false
		}
		return numericBound{fltV: f}, true
	default:
		return numericBound{}, false
	}
}
