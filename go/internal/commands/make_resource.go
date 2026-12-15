package commands

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/console"
	"go.laravel.com/str"

	"github.com/tinovn/tinoleaf/go/internal/commands/modelparse"
)

// reservedModels lists package-level identifiers that the generated resource file already declares or
// imports from Tinoleaf or the framework; a model (or its plural function name) matching one of these is
// refused so the developer writes it by hand.
var reservedModels = []string{
	"Context",
	"Resource",
	"Panel",
	"Table",
	"Form",
	"Column",
	"Field",
	"Builder",
	"Rules",
	"Sometimes",
	"Ability",
	"Request",
	"Values",
}

// titleColumns is the priority order of string columns that name a related record in a table or select.
var titleColumns = []string{"name", "title", "label", "code", "sku", "email", "slug"}

// MakeResource is make:tinoleaf-resource Model [--generate] [--panel=admin] [--lang=vi|en]: a resource,
// its inputs and a policy that refuses everything until the developer says who may do what.
type MakeResource struct {
	generate bool
	panel    string
	lang     string
}

func (*MakeResource) Name() string { return "make:tinoleaf-resource" }

func (*MakeResource) Description() string {
	return "Create a Tinoleaf resource and policy for a model"
}

func (*MakeResource) Arguments() []laravel.Argument {
	return []laravel.Argument{{
		Name:        "MODEL",
		Description: "The model struct name, such as Product or OrderItem",
		Required:    true,
	}}
}

func (m *MakeResource) Flags(flags *flag.FlagSet) {
	flags.BoolVar(&m.generate, "generate", false, "fill the table, the form and the inputs from the model's fields")
	flags.StringVar(&m.panel, "panel", "admin", "panel slug whose folder receives the resource")
	flags.StringVar(&m.lang, "lang", "vi", "language of messages and comments: vi or en")
}

func (m *MakeResource) Run(ctx context.Context, c *console.Console) error {
	return m.runIn(c, config.From(ctx).App.BasePath)
}

func (m *MakeResource) runIn(c *console.Console, base string) error {
	lang, err := parseLang(m.lang)
	if err != nil {
		return err
	}
	panel := m.panel
	if !validPanelSlug(panel) {
		return errors.New(lang.pick(
			"--panel phải là slug gồm chữ thường, số và dấu gạch ngang (ví dụ: admin, warehouse).",
			"--panel must be a slug of lowercase letters, digits and `-` (for example: admin, warehouse).",
		))
	}
	modelName := ""
	if len(c.Args) > 0 {
		modelName = c.Args[0]
	}
	if !validModelName(modelName) {
		return errors.New(lang.pick(
			"Tên model viết như tên struct: Product, OrderItem.",
			"Write the model as its struct name: Product, OrderItem.",
		))
	}
	pluralModel := str.Plural(modelName)
	if isReservedModel(modelName) || isReservedModel(pluralModel) {
		return fmt.Errorf(lang.pick(
			"%s trùng một tên mà tệp sinh ra đã dùng (Tinoleaf hoặc framework): viết resource này bằng tay.",
			"%s clashes with a name the generated file already uses (Tinoleaf or the framework): write this resource by hand.",
		), modelName)
	}
	module, err := modulePath(base)
	if err != nil {
		return fmt.Errorf("%s: %w", lang.pick("Không đọc được go.mod của app", "Could not read the app's go.mod"), err)
	}

	file := snake(modelName)
	var info *modelparse.Model
	var related map[string]relatedModel
	if m.generate {
		modelsDir := filepath.Join(base, "models")
		info, err = modelparse.Parse(modelsDir, modelName)
		if err != nil {
			return fmt.Errorf(lang.pick(
				"Không đọc được models/%s.go; chạy lại không có --generate.",
				"Cannot read models/%s.go; run again without --generate.",
			), file)
		}
		related = loadRelatedModels(modelsDir, info)
	}

	gen, err := generateResource(module, modelName, info, related, lang)
	if err != nil {
		return err
	}
	if _, err := writeNew(c, lang, base, panel+"/resources/"+file+".go", gen.resource); err != nil {
		return err
	}
	if _, err := writeNew(c, lang, base, "policies/"+file+".go", gen.policy); err != nil {
		return err
	}

	if len(gen.leftOut) > 0 {
		c.Warn(lang.pick(
			"Trường không đưa vào bảng, form và input (thêm tay nếu chắc chắn):",
			"Fields left out of the table, the form and the inputs (add them by hand if you are sure):",
		))
		for _, skipped := range gen.leftOut {
			c.Line(fmt.Sprintf("  %s: %s", skipped.Name, skipped.Why))
		}
	}
	for _, check := range gen.checks {
		c.Warn(check)
	}
	c.Info(fmt.Sprintf(lang.pick(
		"Đăng ký trong panel (%s/panel.go):",
		"Register it in the panel (%s/panel.go):",
	), panel))
	c.Line("\tResource(resources." + pluralModel + "())")
	c.Info(lang.pick(
		"và thêm vào import (nếu chưa có):",
		"and add to the imports (if not there yet):",
	))
	c.Line("\t\"" + module + "/" + panel + "/resources\"")
	c.Warn(fmt.Sprintf(lang.pick(
		"Policy của %s đang từ chối mọi việc: resource không hiện và mọi endpoint trả 403 cho tới khi bạn sửa policies/%s.go (ví dụ: return auth.Allow(user.IsAdmin)).",
		"%s policies refuse everything: the resource stays hidden and every endpoint answers 403 until you edit policies/%s.go (for example: return auth.Allow(user.IsAdmin)).",
	), modelName, file))
	return nil
}

// validPanelSlug accepts ^[a-z0-9][a-z0-9-]*$ up to 64 bytes, matching panel.id.
func validPanelSlug(slug string) bool {
	if slug == "" || len(slug) > 64 || slug[0] == '-' {
		return false
	}
	for i := range len(slug) {
		b := slug[i]
		if !(b >= 'a' && b <= 'z' || b >= '0' && b <= '9' || b == '-') {
			return false
		}
	}
	return true
}

// validModelName accepts ^[A-Z][A-Za-z0-9]*$.
func validModelName(name string) bool {
	if len(name) == 0 || name[0] < 'A' || name[0] > 'Z' {
		return false
	}
	for i := 1; i < len(name); i++ {
		c := name[i]
		if !(c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9') {
			return false
		}
	}
	return true
}

func isReservedModel(name string) bool {
	return slices.Contains(reservedModels, name)
}

type relatedModel struct {
	title    modelparse.Field
	hasTitle bool
	hasKey   bool
}

type skippedField struct {
	Name string
	Why  string
}

type generatedResource struct {
	resource string
	policy   string
	leftOut  []skippedField
	checks   []string
}

type inputFieldData struct {
	Name       string
	Column     string
	JSON       string
	CreateType string
	UpdateType string
}

type ruleFieldData struct {
	Field string
	Expr  string
}

type resourceTemplateData struct {
	Header       string
	LeftOutTitle string
	LeftOut      []skippedField
	Module       string
	Model        string
	PluralModel  string
	ResourceDoc  string
	Slug         string
	LabelNote    string
	Label        string
	PluralLabel  string
	QueryNote    string
	WriteTodo    string
	MissingTodo  string
	CreateDoc    string
	UpdateDoc    string
	Generated    bool
	HasTime      bool
	HasDate      bool
	// SoftDelete is the field of a deleted_at *time.Time column: Delete moves a record to the trash.
	SoftDelete      string
	HasRule         bool
	HasUnique       bool
	NeedsStrconv    bool
	HasColumns      bool
	HasFields       bool
	Columns         []string
	FormFields      []string
	Fields          []inputFieldData
	PlainCreate     []string
	SometimesCreate []string
	CreateRules     []ruleFieldData
	UpdateRules     []ruleFieldData
	KeyParse        string
}

func loadRelatedModels(modelsDir string, info *modelparse.Model) map[string]relatedModel {
	out := map[string]relatedModel{}
	if info == nil {
		return out
	}
	for _, f := range info.Fields {
		if f.Relation != "belongs_to" || f.Target == "" {
			continue
		}
		if _, seen := out[f.Target]; seen {
			continue
		}
		target, err := modelparse.Parse(modelsDir, f.Target)
		if err != nil {
			continue
		}
		title, hasTitle := titleColumn(target)
		out[f.Target] = relatedModel{
			title:    title,
			hasTitle: hasTitle,
			hasKey:   modelKeyField(target) != nil,
		}
	}
	return out
}

// titleColumn returns the column that names a record of target in a table or select: the first of
// name, title, label, code, sku, email, slug that is a non-sensitive string column, else its first
// non-sensitive string column.
func titleColumn(target *modelparse.Model) (modelparse.Field, bool) {
	if target == nil {
		return modelparse.Field{}, false
	}
	var texts []modelparse.Field
	for _, f := range target.Fields {
		if f.Column == "" || f.Relation != "" || f.Kind != modelparse.KindString {
			continue
		}
		if SensitiveReason(f.Column, f.JSON == "-", f.Key, false) != ReasonNone {
			continue
		}
		texts = append(texts, f)
	}
	for _, want := range titleColumns {
		for _, f := range texts {
			if f.Column == want {
				return f, true
			}
		}
	}
	if len(texts) > 0 {
		return texts[0], true
	}
	return modelparse.Field{}, false
}

func modelKeyField(m *modelparse.Model) *modelparse.Field {
	if m == nil {
		return nil
	}
	for i := range m.Fields {
		if m.Fields[i].Key {
			return &m.Fields[i]
		}
	}
	return nil
}

func generateResource(module, modelName string, info *modelparse.Model, related map[string]relatedModel, lang Lang) (generatedResource, error) {
	file := snake(modelName)
	pluralModel := str.Plural(modelName)
	pluralSnake := str.Plural(file)
	slug := strings.ReplaceAll(pluralSnake, "_", "-")
	label := strings.ReplaceAll(file, "_", " ")
	pluralLabel := str.UpperFirst(strings.ReplaceAll(pluralSnake, "_", " "))

	data := resourceTemplateData{
		Header: fmt.Sprintf(lang.pick(
			"Resource Tinoleaf cho %s, sinh bởi make:tinoleaf-resource.",
			"Tinoleaf resource for %s, from make:tinoleaf-resource.",
		), modelName),
		LeftOutTitle: lang.pick(
			"Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):",
			"Left out of the table, the form and the inputs (add them by hand if you are sure):",
		),
		Module:      module,
		Model:       modelName,
		PluralModel: pluralModel,
		ResourceDoc: fmt.Sprintf(lang.pick(
			"%s là resource Tinoleaf cho %s.",
			"%s is the Tinoleaf resource for %s.",
		), pluralModel, modelName),
		Slug: slug,
		LabelNote: lang.pick(
			"Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ \"sản phẩm\" và \"Sản phẩm\".",
			"Labels users see: rename them for your users.",
		),
		Label:       label,
		PluralLabel: pluralLabel,
		QueryNote: lang.pick(
			"Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:",
			"Every record, for whoever passes the policy. Filter by user when needed, for example:",
		),
		WriteTodo: lang.pick(
			"TODO(tinoleaf): chạy lại với --generate, hoặc thêm trường vào input rồi ghi bằng model.Create/model.Update.",
			"TODO(tinoleaf): run again with --generate, or add fields to the inputs and write with model.Create/model.Update.",
		),
		CreateDoc: fmt.Sprintf(lang.pick(
			"%sCreateInput là các trường khi tạo: chỉ những trường này được ghi.",
			"%sCreateInput holds the fields of a new record: only these are written.",
		), modelName),
		UpdateDoc: fmt.Sprintf(lang.pick(
			"%sUpdateInput là các trường khi sửa: trường không gửi lên thì giữ nguyên.",
			"%sUpdateInput holds the fields of an edit: a field left out keeps its value.",
		), modelName),
		Generated: info != nil,
	}

	var leftOut []skippedField
	var checks []string
	var missing []string

	if info != nil {
		belongsToByFK := map[string]modelparse.Field{}
		for _, rel := range info.Fields {
			if rel.Relation != "belongs_to" {
				continue
			}
			if fk, ok := info.ForeignKey(rel); ok {
				if _, exists := belongsToByFK[fk.Name]; !exists {
					belongsToByFK[fk.Name] = rel
				}
			}
		}

		for _, f := range info.Fields {
			if f.Column == "deleted_at" && f.Type == "*time.Time" {
				data.SoftDelete = f.Name
				data.HasTime = true
			}
		}
		for _, f := range info.Fields {
			if f.Column == "" || f.Relation != "" {
				continue
			}
			why := SensitiveReason(f.Column, f.JSON == "-", f.Key, modelName == "User")
			mapping := modelparse.Map(info, f)
			if why != ReasonNone || mapping.Skip != "" {
				if !f.Pointer && !f.Default && why != ReasonSetByApp {
					missing = append(missing, f.Name)
				}
				var reasonText string
				if why != ReasonNone {
					reasonText = why.Text(lang)
				} else {
					reasonText = fmt.Sprintf(lang.pick("kiểu %s chưa có ô nhập", "type %s has no input yet"), f.Type)
				}
				leftOut = append(leftOut, skippedField{Name: f.Name, Why: reasonText})
				continue
			}

			var relTarget, relTitleName, relTitleType string
			var relExists bool
			if rel, hasRel := belongsToByFK[f.Name]; hasRel {
				if mapping.Input == modelparse.InputSelectRelation {
					if known, ok := related[rel.Target]; ok && known.hasTitle {
						relTarget = rel.Target
						relTitleName = known.title.Name
						if known.title.Pointer {
							relTitleType = "**string"
						} else {
							relTitleType = "*string"
						}
						relExists = known.hasKey
					}
				}
				if relTarget != "" {
					checks = append(checks, fmt.Sprintf(lang.pick(
						"Quan hệ %s cần resource của %s trong panel; thiếu thì panel không khởi động.",
						"The relationship %s needs a resource of %s in the panel, or the panel does not boot.",
					), f.Name, rel.Target))
				} else {
					checks = append(checks, fmt.Sprintf(lang.pick(
						"Kiểm lại %s: không đọc được cột tiêu đề hoặc khoá của %s, nên để ô nhập thường và không kiểm bản ghi có tồn tại.",
						"Check %s: the title column or the key of %s is unknown, so it is a plain input and the inputs do not check that the record exists.",
					), f.Name, rel.Target))
					if mapping.Input == modelparse.InputSelectRelation {
						mapping = modelparse.Map(nil, f)
					}
				}
			}

			if mapping.Unique {
				checks = append(checks, fmt.Sprintf(lang.pick(
					"Kiểm lại %s: input kiểm unique; bỏ nếu cột không có khoá unique.",
					"Check %s: the inputs check unique; drop it if the column is not unique.",
				), f.Name))
			}

			if f.Kind == modelparse.KindTime {
				data.HasTime = true
			}
			if f.Kind == modelparse.KindDate {
				data.HasDate = true
			}

			required := !f.Pointer && !f.Default && f.Kind != modelparse.KindBool
			colExpr, formExpr, baseRules := fieldBuilders(f, mapping, relTarget, relTitleName, relTitleType, relExists, required)
			if colExpr != "" {
				data.Columns = append(data.Columns, colExpr)
			}
			data.FormFields = append(data.FormFields, formExpr)

			goType := canonicalType(f)
			createType := goType
			if !f.Pointer && f.Default {
				createType = "validation.Sometimes[" + goType + "]"
				data.SometimesCreate = append(data.SometimesCreate, f.Name)
			} else {
				data.PlainCreate = append(data.PlainCreate, f.Name)
			}
			jsonName := f.JSON
			if jsonName == "" {
				jsonName = f.Column
			}
			data.Fields = append(data.Fields, inputFieldData{
				Name:       f.Name,
				Column:     f.Column,
				JSON:       jsonName,
				CreateType: createType,
				UpdateType: "validation.Sometimes[" + goType + "]",
			})

			createRules := slices.Clone(baseRules)
			updateRules := slices.Clone(baseRules)
			if mapping.Unique {
				data.HasUnique = true
				colArg := ""
				if jsonName != f.Column {
					colArg = fmt.Sprintf("%q", f.Column)
				}
				createRules = append(createRules, fmt.Sprintf("model.Unique[models.%s](%s)", modelName, colArg))
				updateRules = append(updateRules, fmt.Sprintf("model.Unique[models.%s](%s).Ignore(key)", modelName, colArg))
			}
			if len(createRules) > 0 {
				data.HasRule = true
				data.CreateRules = append(data.CreateRules, ruleFieldData{
					Field: f.Name,
					Expr:  strings.Join(createRules, ", "),
				})
			}
			if len(updateRules) > 0 {
				data.HasRule = true
				data.UpdateRules = append(data.UpdateRules, ruleFieldData{
					Field: f.Name,
					Expr:  strings.Join(updateRules, ", "),
				})
			}
		}

		if len(missing) > 0 {
			list := strings.Join(missing, ", ")
			checks = append(checks, fmt.Sprintf(lang.pick(
				"Kiểm lại Create: %s bắt buộc nhưng không có trong input, Create sẽ báo thiếu cột. Đặt giá trị trong Create.",
				"Check Create: %s is required but not in the input, so Create fails on a missing column. Set it in Create.",
			), list))
			data.MissingTodo = fmt.Sprintf(lang.pick(
				"TODO(tinoleaf): %s bắt buộc nhưng không có trong input; đặt giá trị ở đây, ví dụ record.%s = ...",
				"TODO(tinoleaf): %s is required but not in the input; set it here, for example record.%s = ...",
			), list, missing[0])
		}
		if data.HasUnique {
			data.KeyParse, data.NeedsStrconv = keyParseSnippet(modelKeyField(info))
		}
	}

	data.LeftOut = leftOut
	data.HasColumns = len(data.Columns) > 0
	data.HasFields = len(data.Fields) > 0

	resourceSrc, err := render("resource.go.tmpl", data)
	if err != nil {
		return generatedResource{}, err
	}
	policySrc, err := policyFile(module, modelName, data.SoftDelete != "", lang)
	if err != nil {
		return generatedResource{}, err
	}
	return generatedResource{
		resource: resourceSrc,
		policy:   policySrc,
		leftOut:  leftOut,
		checks:   checks,
	}, nil
}

func fieldBuilders(
	f modelparse.Field,
	mapping modelparse.Mapping,
	relTarget, relTitleName, relTitleType string,
	relExists, required bool,
) (colExpr, formExpr string, rules []string) {
	if required {
		rules = append(rules, "rule.Required")
	}

	switch mapping.Column {
	case modelparse.ColumnTextRelation:
		colExpr = fmt.Sprintf(
			"tinoleaf.NewTextColumn(&r.%s).Relationship(func(t *models.%s) %s { return &t.%s })",
			f.Name, relTarget, relTitleType, relTitleName,
		)
	case modelparse.ColumnText:
		if mapping.Searchable {
			colExpr = fmt.Sprintf("tinoleaf.NewTextColumn(&r.%s).Searchable().Sortable()", f.Name)
		} else {
			colExpr = fmt.Sprintf("tinoleaf.NewTextColumn(&r.%s)", f.Name)
		}
	case modelparse.ColumnToggle:
		colExpr = fmt.Sprintf("tinoleaf.NewToggleColumn(&r.%s)", f.Name)
	case modelparse.ColumnMoney:
		colExpr = fmt.Sprintf("tinoleaf.NewMoneyColumn(&r.%s).Sortable()", f.Name)
	case modelparse.ColumnNumber:
		colExpr = fmt.Sprintf("tinoleaf.NewNumberColumn(&r.%s)", f.Name)
	case modelparse.ColumnDate:
		colExpr = fmt.Sprintf("tinoleaf.NewDateColumn(&r.%s).Sortable()", f.Name)
	}

	switch mapping.Input {
	case modelparse.InputSelectRelation:
		formExpr = fmt.Sprintf(
			"tinoleaf.NewSelect(&r.%s).Relationship(func(t *models.%s) %s { return &t.%s })",
			f.Name, relTarget, relTitleType, relTitleName,
		)
		if relExists {
			rules = append(rules, fmt.Sprintf("model.Exists[models.%s]()", relTarget))
		}
	case modelparse.InputTextarea:
		formExpr = fmt.Sprintf("tinoleaf.NewTextarea(&r.%s)", f.Name)
		rules = append(rules, "rule.Max(10000)")
	case modelparse.InputText:
		formExpr = fmt.Sprintf("tinoleaf.NewTextInput(&r.%s)", f.Name)
		rules = append(rules, "rule.Max(255)")
	case modelparse.InputToggle:
		formExpr = fmt.Sprintf("tinoleaf.NewToggle(&r.%s)", f.Name)
	case modelparse.InputMoney:
		formExpr = fmt.Sprintf("tinoleaf.NewMoneyInput(&r.%s)", f.Name)
		rules = append(rules, "rule.Min(0)")
	case modelparse.InputNumber:
		formExpr = fmt.Sprintf("tinoleaf.NewNumberInput(&r.%s)", f.Name)
	case modelparse.InputDateTime:
		formExpr = fmt.Sprintf("tinoleaf.NewDateTimePicker(&r.%s)", f.Name)
	case modelparse.InputDate:
		formExpr = fmt.Sprintf("tinoleaf.NewDatePicker(&r.%s)", f.Name)
	}

	if required {
		formExpr += ".Required()"
	}
	return colExpr, formExpr, rules
}

func canonicalType(f modelparse.Field) string {
	switch f.Kind {
	case modelparse.KindTime:
		if f.Pointer {
			return "*time.Time"
		}
		return "time.Time"
	case modelparse.KindDate:
		if f.Pointer {
			return "*date.Date"
		}
		return "date.Date"
	default:
		return f.Type
	}
}

func keyParseSnippet(key *modelparse.Field) (code string, needsStrconv bool) {
	if key == nil {
		return `key := r.PathValue("key")`, false
	}
	switch key.Type {
	case "string":
		return `key := r.PathValue("key")`, false
	case "int64":
		return "key, err := strconv.ParseInt(r.PathValue(\"key\"), 10, 64)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}", true
	case "int32":
		return "parsed, err := strconv.ParseInt(r.PathValue(\"key\"), 10, 32)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := int32(parsed)", true
	case "int16":
		return "parsed, err := strconv.ParseInt(r.PathValue(\"key\"), 10, 16)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := int16(parsed)", true
	case "int8":
		return "parsed, err := strconv.ParseInt(r.PathValue(\"key\"), 10, 8)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := int8(parsed)", true
	case "int":
		return "parsed, err := strconv.ParseInt(r.PathValue(\"key\"), 10, 0)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := int(parsed)", true
	case "uint64":
		return "key, err := strconv.ParseUint(r.PathValue(\"key\"), 10, 64)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}", true
	case "uint32":
		return "parsed, err := strconv.ParseUint(r.PathValue(\"key\"), 10, 32)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := uint32(parsed)", true
	case "uint16":
		return "parsed, err := strconv.ParseUint(r.PathValue(\"key\"), 10, 16)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := uint16(parsed)", true
	case "uint8":
		return "parsed, err := strconv.ParseUint(r.PathValue(\"key\"), 10, 8)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := uint8(parsed)", true
	case "uint":
		return "parsed, err := strconv.ParseUint(r.PathValue(\"key\"), 10, 0)\n\tif err != nil {\n\t\treturn validation.Rules{}, err\n\t}\n\tkey := uint(parsed)", true
	default:
		return `key := r.PathValue("key")`, false
	}
}
