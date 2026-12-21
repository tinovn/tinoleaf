<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** One item in Section.items: either a form Field or a Fieldset ($defs/SectionItem). */
interface SectionItem
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'text' => TextField::class,
        'textarea' => TextareaField::class,
        'select' => SelectField::class,
        'toggle' => ToggleField::class,
        'number' => NumberField::class,
        'money' => MoneyField::class,
        'date' => DateField::class,
        'datetime' => DatetimeField::class,
        'multi_select' => MultiSelectField::class,
        'checkbox_list' => CheckboxListField::class,
        'radio' => RadioField::class,
        'tags' => TagsField::class,
        'file_upload' => FileUploadField::class,
        'json' => JsonField::class,
        'repeater' => RepeaterField::class,
        'fieldset' => Fieldset::class,
    ];
}
