<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Link rendering mode of a TextColumn or TextEntry. */
enum TextLink: string
{
    case Page = 'page';
    case Download = 'download';
    /** A page of another site, in a new tab (schema 1.23). */
    case External = 'external';
}
