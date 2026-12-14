//! {{header}}

pub mod resources;

use tinoleaf::prelude::*;

use crate::models::User;
use crate::policies::AdminPolicy;

pub fn panel() -> Panel<User> {
    Panel::make("{{id}}")
        .path("{{path}}")
        .brand({{brand}})
        .locale(Locale::Vi)
        .access(AdminPolicy::view_panel)
        .login_guard(AdminPolicy::login_guard)
}
