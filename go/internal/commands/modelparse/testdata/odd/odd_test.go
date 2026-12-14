package odd

// Odd duplicates the struct name from odd.go inside a _test.go file and must be ignored.
type Odd struct {
	FromTestFile string
}

// OnlyInTest exists only in a _test.go file and must not be found by Parse.
type OnlyInTest struct {
	ID int64
}

func (Odd) TableName() string {
	return "wrong_from_test"
}

func (Odd) TestOnlyMethod() {}
