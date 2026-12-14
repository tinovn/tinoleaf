// Package schematest checks JSON documents against schema/v1/tinoleaf.schema.json of this repository, the
// contract every Tinoleaf server meets. It reads the schema from the source tree, so it only works in tests
// run from a checkout of the repository.
package schematest

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

// SchemaURL is the $id of tinoleaf.schema.json.
const SchemaURL = "urn:tinoleaf:schema:v1"

// SchemaDir returns the absolute path of schema/v1 in this checkout.
func SchemaDir() string {
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		panic("schematest: cannot locate the source file")
	}
	// go/internal/schematest/schematest.go → repository root
	return filepath.Join(filepath.Dir(file), "..", "..", "..", "schema", "v1")
}

var (
	compileOnce sync.Once
	compiler    *jsonschema.Compiler
	compileErr  error
	mu          sync.Mutex
	compiled    = map[string]*jsonschema.Schema{}
)

func load() (*jsonschema.Compiler, error) {
	compileOnce.Do(func() {
		f, err := os.Open(filepath.Join(SchemaDir(), "tinoleaf.schema.json"))
		if err != nil {
			compileErr = err
			return
		}
		defer f.Close()
		doc, err := jsonschema.UnmarshalJSON(f)
		if err != nil {
			compileErr = err
			return
		}
		c := jsonschema.NewCompiler()
		c.DefaultDraft(jsonschema.Draft2020)
		if err := c.AddResource(SchemaURL, doc); err != nil {
			compileErr = err
			return
		}
		compiler = c
	})
	return compiler, compileErr
}

// Schema returns the compiled schema of $defs/<def>.
func Schema(def string) (*jsonschema.Schema, error) {
	c, err := load()
	if err != nil {
		return nil, err
	}
	mu.Lock()
	defer mu.Unlock()
	if s, ok := compiled[def]; ok {
		return s, nil
	}
	s, err := c.Compile(SchemaURL + "#/$defs/" + def)
	if err != nil {
		return nil, err
	}
	compiled[def] = s
	return s, nil
}

// Check returns an error when body is not valid JSON or does not meet $defs/<def>.
func Check(def string, body []byte) error {
	s, err := Schema(def)
	if err != nil {
		return err
	}
	doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(body))
	if err != nil {
		return err
	}
	return s.Validate(doc)
}

// Assert fails the test when body does not meet $defs/<def>.
func Assert(t testing.TB, def string, body []byte) {
	t.Helper()
	if err := Check(def, body); err != nil {
		t.Fatalf("response is not a valid %s of schema v1: %v\nbody: %s", def, err, body)
	}
}
