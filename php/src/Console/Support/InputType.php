<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Tinoleaf form field builder selected by FieldMapper for a model column.
 */
enum InputType: string
{
    case None = 'none';
    case Text = 'text';
    case Textarea = 'textarea';
    case Toggle = 'toggle';
    case Money = 'money';
    case Number = 'number';
    case DateTime = 'datetime';
    case Date = 'date';
    case SelectRelation = 'select_relation';
}
