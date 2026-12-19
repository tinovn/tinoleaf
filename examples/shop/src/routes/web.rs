use laravel::prelude::*;

use crate::http::handlers::{welcome, working_store};

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);
    route.get("/shop/working-store", working_store::show);
    route.put("/shop/working-store", working_store::update);

    route.fallback(async || laravel::abort(404));
}
