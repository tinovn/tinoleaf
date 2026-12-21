<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Corner radius of an ImageColumn thumbnail. */
enum ImageRounded: string
{
    case Md = 'md';
    case Full = 'full';
}
