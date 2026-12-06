import config from './advancedCreateConfig.json' with { type: 'json' };
import creditBands from './advancedCreateCreditBands.json' with { type: 'json' };
import serverShortNames from './advancedCreateServerShortNames.json' with { type: 'json' };

/** Catalog plus the duration price table and compact server labels. Neither is an output. */
export const advancedCreateCatalog = { ...config, creditBands, serverShortNames };
