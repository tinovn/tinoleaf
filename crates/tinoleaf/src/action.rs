//! The actions of 0.1.0: edit and delete a row, delete the selected rows. Custom actions come in 0.2.0.

use crate::schema::{BulkAction, RowAction};

/// Opens the edit page of the row; shown when the user may update it.
#[derive(Clone, Copy, Debug)]
pub struct EditAction;

/// Deletes the row after a confirmation; shown when the user may delete it.
#[derive(Clone, Copy, Debug)]
pub struct DeleteAction;

/// Deletes the selected rows after a confirmation; the server checks `delete` for each one.
#[derive(Clone, Copy, Debug)]
pub struct BulkDeleteAction;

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
