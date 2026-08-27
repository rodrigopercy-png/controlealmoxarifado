import { SetMetadata } from '@nestjs/common';

export const SKIP_CONSENT_CHECK_KEY = 'skipConsentCheck';

/**
 * Uso: @SkipConsentCheck() em rotas que precisam funcionar mesmo com termo
 * pendente - ex.: os proprios endpoints de LGPD (senao o usuario fica preso
 * num loop), login, refresh e logout.
 */
export const SkipConsentCheck = () => SetMetadata(SKIP_CONSENT_CHECK_KEY, true);
