use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{FieldBase, FormField, field_options};
use crate::schema::FieldKind;
use crate::upload_security::{DEFAULT_MAX_KB, RASTER_IMAGES};
use crate::value::FileValue;

/// Where a [`FileUpload`] field keeps its files.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct UploadSpec {
    /// A disk of the app's `filesystems` configuration.
    pub(crate) disk: String,
    /// Folder of the disk for this field's files, such as `products`.
    pub(crate) directory: Option<String>,
}

/// One or more files kept on a private storage disk, the column holding each file's path on that
/// disk: `FileUpload::make(Product::image_path).image().directory("products")`. A file is read from its
/// first bytes, never from its name, and only the types in [`accepted_types`](Self::accepted_types) are
/// kept; SVG, HTML and scripts never are. The browser loads files through the panel's own routes, with the
/// same checks as opening the record.
#[derive(Clone, Debug)]
pub struct FileUpload<M> {
    base: FieldBase,
    image: bool,
    multiple: bool,
    max_files: Option<u8>,
    max_kb: Option<u32>,
    accept: Vec<String>,
    disk: Option<String>,
    directory: Option<String>,
    constraints_hint: bool,
    model: PhantomData<fn() -> M>,
}

field_options!(FileUpload);

impl<M: Model> FileUpload<M> {
    /// Takes a `String` or `Option<String>` column for one file, a list of strings for
    /// [`multiple`](Self::multiple).
    pub fn make<T: FileValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            image: false,
            multiple: false,
            max_files: None,
            max_kb: None,
            accept: Vec::new(),
            disk: None,
            directory: None,
            constraints_hint: true,
            model: PhantomData,
        }
    }
}

impl<M> FileUpload<M> {
    /// Only JPEG, PNG, WebP and GIF images, with a preview.
    #[must_use]
    pub fn image(mut self) -> Self {
        self.image = true;
        self
    }

    /// Several files, kept in order in a list column.
    #[must_use]
    pub fn multiple(mut self) -> Self {
        self.multiple = true;
        self
    }

    /// Most files of a [`multiple`](Self::multiple) field, 1 to 20.
    #[must_use]
    pub fn max_files(mut self, max_files: u8) -> Self {
        self.max_files = Some(max_files);
        self
    }

    /// Largest file in kilobytes, at most 20480. Default: 5120.
    #[must_use]
    pub fn max_kb(mut self, max_kb: u32) -> Self {
        self.max_kb = Some(max_kb);
        self
    }

    /// The MIME types the field keeps, such as `["application/pdf", "image/png"]`; required without
    /// [`image`](Self::image).
    #[must_use]
    pub fn accepted_types<S: Into<String>>(mut self, types: impl IntoIterator<Item = S>) -> Self {
        self.accept = types.into_iter().map(Into::into).collect();
        self
    }

    /// A disk of the app's `filesystems` configuration. Default: `local`, which is private.
    #[must_use]
    pub fn disk(mut self, disk: impl Into<String>) -> Self {
        self.disk = Some(disk.into());
        self
    }

    /// Folder of the disk for this field's files, such as `products` (lowercase letters, digits, `-`,
    /// `_` and `/`). Default: `tinoleaf/{panel}/{resource}/{field}`.
    #[must_use]
    pub fn directory(mut self, directory: impl Into<String>) -> Self {
        self.directory = Some(directory.into());
        self
    }

    /// Shows or hides the automatic file-count, format, and size summary below the dropzone. Default: `true`.
    #[must_use]
    pub fn constraints_hint(mut self, enabled: bool) -> Self {
        self.constraints_hint = enabled;
        self
    }
}

impl<M> From<FileUpload<M>> for FormField<M> {
    fn from(field: FileUpload<M>) -> Self {
        let accept = if field.accept.is_empty() && field.image {
            RASTER_IMAGES.iter().map(|mime| (*mime).to_owned()).collect()
        } else {
            field.accept
        };
        let kind = FieldKind::FileUpload {
            image: field.image,
            multiple: field.multiple,
            max_files: field.max_files,
            max_kb: field.max_kb.unwrap_or(DEFAULT_MAX_KB),
            accept,
            no_constraints_hint: !field.constraints_hint,
        };
        let mut spec = field.base.spec(kind, None);
        spec.upload = Some(UploadSpec {
            disk: field.disk.unwrap_or_else(|| "local".to_owned()),
            directory: field.directory,
        });
        FormField::new(spec)
    }
}
