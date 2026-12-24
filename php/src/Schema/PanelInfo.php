<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Panel routing prefix, branding, locale, time zone, and chrome options ($defs/PanelInfo). */
final readonly class PanelInfo implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public string $path,
        public Brand $brand,
        public Locale $locale,
        public string $timezone,
        public ?PanelArea $area = null,
        public ?string $environment_label = null,
        public bool $has_profile = false,
        #[ValueKind('const_true')]
        public bool $compact_topbar = false,
        public ?ContextPickerRef $context_picker = null,
        public ?Appearance $appearance = null,
        /** Leave the staff badge out of the top bar and the sign-in page of a staff area (schema/v1 1.22). */
        #[ValueKind('const_true')]
        public bool $hide_staff_badge = false,
        /** The panel is in `locale` only, without a language switch (schema/v1 1.22). */
        #[ValueKind('const_true')]
        public bool $single_locale = false,
        /** Text of entries without a value on record pages (schema/v1 1.23); null draws a dash. */
        public ?string $empty_entry_text = null,
        /** Every group of page tabs is a bar along the edges of the frame on each page that shows them (schema/v1 1.24). */
        #[ValueKind('const_true')]
        public bool $flush_tabs = false,
    ) {}
}
