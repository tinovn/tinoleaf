<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** HTML input type of a TextField. */
enum TextInputType: string
{
    case Text = 'text';
    case Email = 'email';
    case Tel = 'tel';
    case Url = 'url';
}
