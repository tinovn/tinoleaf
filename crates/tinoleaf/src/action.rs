//! Built-in table actions: view, edit and delete a row, and delete the selected rows.

use crate::schema::{BulkAction, RowAction};

/// Opens the read-only view page of the row; shown when the user may view it.
#[derive(Clone, Copy, Debug)]
pub struct ViewAction;

/// Opens the edit page of the row; shown when the user may update it.
#[derive(Clone, Copy, Debug)]
pub struct EditAction;

/// Deletes the row after a confirmation; shown when the user may delete it.
#[derive(Clone, Copy, Debug)]
pub struct DeleteAction;

/// Deletes the selected rows after a confirmation; the server checks `delete` for each one.
#[derive(Clone, Copy, Debug)]
pub struct BulkDeleteAction;

impl From<ViewAction> for RowAction {
    fn from(_: ViewAction) -> Self {
        RowAction::View
    }
}

impl From<EditAction> for RowAction {
    fn from(_: EditAction) -> Self {
        RowAction::Edit
    }
}

impl From<DeleteAction> for RowAction {
    fn from(_: DeleteAction) -> Self {
        RowAction::Delete
    }
}

impl From<BulkDeleteAction> for BulkAction {
    fn from(_: BulkDeleteAction) -> Self {
        BulkAction::BulkDelete
    }
}
