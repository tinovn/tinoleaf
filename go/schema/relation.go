package schema

// RelationKind identifies the relationship cardinality managed by a RelationManager.
type RelationKind string

const (
	// RelationKindHasMany manages child records linked by a foreign key on the child table.
	RelationKindHasMany RelationKind = "has_many"
	// RelationKindBelongsToMany manages records linked through a pivot table.
	RelationKindBelongsToMany RelationKind = "belongs_to_many"
)

// RelationCan describes what the current user may do inside a relation manager.
// Create applies only to has_many; Attach and Detach apply only to belongs_to_many.
type RelationCan struct {
	Create bool `json:"create"`
	Attach bool `json:"attach"`
	Detach bool `json:"detach"`
}

// RelationManager describes a related-records manager rendered below an edit or view page.
type RelationManager struct {
	Name     string       `json:"name"`
	Kind     RelationKind `json:"kind"`
	Title    string       `json:"title"`
	Resource ResourceMeta `json:"resource"`
	Icon     Icon         `json:"icon,omitempty"`
	Can      RelationCan  `json:"can"`
	Table    Table        `json:"table"`
	Form     *Form        `json:"form,omitempty"`
}

// AttachRequest is the JSON request body of POST {path}/_relations/{resource}/{key}/{relation}/_attach.
type AttachRequest struct {
	ID string `json:"id"`
}

// DetachRequest is the JSON request body of POST {path}/_relations/{resource}/{key}/{relation}/_detach.
type DetachRequest struct {
	IDs []string `json:"ids"`
}
