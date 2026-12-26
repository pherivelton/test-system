import type { MixedList } from 'typeorm';
import { CreateLinks1798034294778 } from './1798034294778-CreateLinks.js';
import { AddClicksToLinks1798035423795 } from './1798035423795-AddClicksToLinks.js';
import { CreateUsersAndSessions1798132101404 } from './1798132101404-CreateUsersAndSessions.js';
import { AddUserToLinks1798132761017 } from './1798132761017-AddUserToLinks.js';
import { IncreaseLinkCode1798138481844 } from './1798138481844-IncreaseLinkCode.js';
import { AddExpiresAtToLinks1798138697748 } from './1798138697748-AddExpiresAtToLinks.js';
import { CreateClicks1798140160496 } from './1798140160496-CreateClicks.js';
import { CreateClickFailures1798209612971 } from './1798209612971-CreateClickFailures.js';
import { CreateLinkDevices1798209865474 } from './1798209865474-CreateLinkDevices.js';
import { AddUrlChangedAtToLinks1798249474771 } from './1798249474771-AddUrlChangedAtToLinks.js';
import { CreateEmailTokens1798251794054 } from './1798251794054-CreateEmailTokens.js';
import { AddEmailVerifiedAtToUsers1798290000000 } from './1798290000000-AddEmailVerifiedAtToUsers.js';
import { AddDisabledAtToLinksAndUsers1798309040713 } from './1798309040713-AddDisabledAtToLinksAndUsers.js';

// Adicione aqui cada migration gerada, em ordem. A lista explícita funciona
// igual no build (dist/), nos testes e na CLI do TypeORM.
export const migrations: MixedList<Function> = [
  CreateLinks1798034294778,
  AddClicksToLinks1798035423795,
  CreateUsersAndSessions1798132101404,
  AddUserToLinks1798132761017,
  IncreaseLinkCode1798138481844,
  AddExpiresAtToLinks1798138697748,
  CreateClicks1798140160496,
  CreateClickFailures1798209612971,
  CreateLinkDevices1798209865474,
  AddUrlChangedAtToLinks1798249474771,
  CreateEmailTokens1798251794054,
  AddEmailVerifiedAtToUsers1798290000000,
  AddDisabledAtToLinksAndUsers1798309040713,
];
