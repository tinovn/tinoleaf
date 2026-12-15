//! {{header}}

use laravel::auth::policy;

use crate::models::{{models}};

pub struct {{Model}}Policy;

#[policy]
impl {{Model}}Policy {
    pub fn view_any(_user: &User) -> bool {
        // {{todo}}
        false
    }

    pub fn view(_user: &User, _record: &{{Model}}) -> bool {
        // {{todo}}
        false
    }

    pub fn create(_user: &User) -> bool {
        // {{todo}}
        false
    }

    pub fn update(_user: &User, _record: &{{Model}}) -> bool {
        // {{todo}}
        false
    }

    pub fn delete(_user: &User, _record: &{{Model}}) -> bool {
        // {{todo}}
        false
    }
{{trash_abilities}}}
