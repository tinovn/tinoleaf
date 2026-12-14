// Package schema defines the Go types for Tinoleaf schema v1.
//
// The contract is schema/v1/tinoleaf.schema.json in the repository root. Every
// Tinoleaf server language emits the same JSON, encoded here with encoding/json/v2:
// node unions carry a "type" discriminator, optional fields omit their key when
// unset (including false flags and empty optional slices), required slices always
// marshal as JSON arrays (never null), record keys are strings, and money amounts
// are int64 counts of minor currency units.
package schema

// SchemaVersion is the schema version emitted by this package.
const SchemaVersion = 1
