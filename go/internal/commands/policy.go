package commands

// policyFile is policies/<model>.go: the five abilities of a resource, each refusing until the developer
// says who may.
func policyFile(module, model string, lang Lang) (string, error) {
	return render("policy.go.tmpl", map[string]string{
		"Module": module,
		"Model":  model,
		"Header": lang.pick("Ai được làm gì với "+model+". Mặc định từ chối hết: sửa từng hàm trước khi dùng resource.",
			"Who may do what with "+model+". Everything is refused: edit each function before using the resource."),
		"ViewAny": lang.pick("ai thấy danh sách.", "who sees the list."),
		"View":    lang.pick("ai xem một bản ghi.", "who sees one record."),
		"Create":  lang.pick("ai tạo mới.", "who creates."),
		"Update":  lang.pick("ai sửa bản ghi này.", "who edits this record."),
		"Delete":  lang.pick("ai xoá bản ghi này.", "who deletes this record."),
		"Todo":    lang.pick("TODO(tinoleaf): cho phép ai? Ví dụ: return auth.Allow(user.IsAdmin)", "TODO(tinoleaf): who may? For example: return auth.Allow(user.IsAdmin)"),
	})
}
