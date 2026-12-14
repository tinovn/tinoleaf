// Package foldsql holds what the core and package sqlitefold share: the name of the SQLite function and
// whether it was registered in this process.
package foldsql

import "sync/atomic"

// Function is the SQL name of the folding function sqlitefold registers.
const Function = "tinoleaf_fold"

// Registered is set by sqlitefold's init.
var Registered atomic.Bool
