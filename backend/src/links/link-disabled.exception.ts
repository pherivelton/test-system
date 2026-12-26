import { GoneException } from '@nestjs/common';

/** O link foi desativado, ou a conta dele foi bloqueada. */
export class LinkDisabledException extends GoneException {
  constructor() {
    super('Link desativado');
  }
}
