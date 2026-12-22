<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Vietnamese business or personal identifier format validated and normalized on the server ($defs/VnTextFormat, schema/v1 1.19). */
enum VnTextFormat: string
{
    case TaxCode = 'tax_code';
    case EnterpriseTaxCode = 'enterprise_tax_code';
    case Cccd = 'cccd';
    case Phone = 'phone';
    case PhoneWithLandline = 'phone_with_landline';
}
