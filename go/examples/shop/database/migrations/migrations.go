package migrations

import "go.laravel.com/db"

// All lists the application's migrations, which migrate runs in name order.
var All = []db.Migration{
	{Name: "0001_01_01_000000_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000001_create_sessions_table", Run: createSessionsTable},
	{Name: "0001_01_01_000002_create_cache_table", Run: createCacheTable},
	{Name: "0001_01_01_000003_create_jobs_table", Run: createJobsTable},
	{Name: "2026_12_14_000001_create_categories_table", Run: createCategoriesTable},
	{Name: "2026_12_14_000002_create_products_table", Run: createProductsTable},
	{Name: "2026_12_14_000003_create_customers_table", Run: createCustomersTable},
	{Name: "2026_12_14_000004_create_orders_table", Run: createOrdersTable},
	{Name: "2026_12_15_000001_add_product_multi_fields", Run: addProductMultiFields},
	{Name: "2026_12_16_000001_add_deleted_at_to_products", Run: addDeletedAtToProducts},
	{Name: "2026_12_17_000001_create_tags_table", Run: createTagsTable},
	{Name: "2026_12_18_000001_add_image_path_to_products", Run: addImagePathToProducts},
	{Name: "2026_12_18_000002_create_tinoleaf_notifications_table", Run: createTinoleafNotificationsTable},
	{Name: "2026_12_18_000010_add_is_warehouse_to_users", Run: addIsWarehouseToUsers},
	{Name: "2026_12_19_000001_create_tinoleaf_two_factor_table", Run: createTinoleafTwoFactorTable},
	{Name: "2026_12_19_000002_add_staff_fields_to_users", Run: addStaffFieldsToUsers},
	{Name: "2026_12_20_000001_add_promo_and_specs_to_products", Run: addPromoAndSpecsToProducts},
	{Name: "2026_12_20_000002_add_note_to_orders", Run: addNoteToOrders},
	{Name: "2026_12_21_000001_add_v18_fields_to_catalog", Run: addV18FieldsToCatalog},
	{Name: "2026_12_22_000001_create_tinoleaf_table_preferences_table", Run: createTinoleafTablePreferencesTable},
	{Name: "2026_12_22_000002_create_tinoleaf_saved_views_table", Run: createTinoleafSavedViewsTable},
	{Name: "2026_12_22_000012_add_vn_fields_to_customers", Run: addVnFieldsToCustomers},
}
