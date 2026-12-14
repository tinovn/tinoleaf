package tinoleaf

import "reflect"

// relation points a foreign-key column, field or filter at the model it belongs to and names that model's
// title column. Builders take it as a typed function, so a wrong model or field does not compile:
//
//	NewTextColumn(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })
//
// The target model must have a resource in the same panel: titles and choices are read through that
// resource's Query and CanViewAny, so a user never sees a record its own policies hide.
type relation struct {
	target reflect.Type
	title  func(proto reflect.Value) fieldRef
}

// belongsTo is the relation to model R whose title is the field title returns.
func belongsTo[R any, V any](title func(target *R) *V) relation {
	if title == nil {
		panic("tinoleaf: Relationship takes a function returning the title field, such as func(c *Category) *string { return &c.Name }")
	}
	return relation{
		target: reflect.TypeFor[R](),
		title: func(proto reflect.Value) fieldRef {
			return refOf(title(proto.Interface().(*R)))
		},
	}
}

func (r relation) valid() bool { return r.target != nil }
