pub mod demo_notifications;
mod demo_users;
mod inspire;
mod make_tinoleaf_user;

use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
    schedule.command("inspire").hourly();
}
