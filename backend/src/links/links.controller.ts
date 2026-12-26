import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  hours,
  minutes,
  ThrottlerException,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { DevicesService, type LinkDevices } from './devices.service.js';
import type { Link } from './link.entity.js';
import {
  createLinkSchema,
  linkIdSchema,
  statsPeriodSchema,
  updateLinkSchema,
  type CreateLink,
  type UpdateLink,
} from './links.schemas.js';
import { LinksService } from './links.service.js';
import { StatsService, type LinkStats } from './stats.service.js';

// Limites de cada conta. As estatísticas e os aparelhos somam em uma contagem só.
const LINKS_PER_HOUR = 30;
const QUERIES_PER_MINUTE = 60;

@Controller('links')
export class LinksController {
  constructor(
    private readonly links: LinksService,
    private readonly stats: StatsService,
    private readonly devices: DevicesService,
    @Inject(ThrottlerStorage) private readonly attempts: ThrottlerStorage,
  ) {}

  @Post()
  async create(
    @Body({ schema: createLinkSchema }) body: CreateLink,
    @CurrentUser('id') userId: number,
  ): Promise<Link> {
    await this.count(
      `create-link:${userId}`,
      hours(1),
      LINKS_PER_HOUR,
      `Você já criou ${LINKS_PER_HOUR} links na última hora. Espere um pouco e tente de novo`,
    );
    return this.links.create(body, userId);
  }

  @Get()
  findAll(@CurrentUser('id') userId: number): Promise<Link[]> {
    return this.links.findAll(userId);
  }

  @Get(':id/stats')
  async getStats(
    @Param('id', { schema: linkIdSchema }) id: number,
    @Query('days', { schema: statsPeriodSchema }) period: number,
    @CurrentUser('id') userId: number,
  ): Promise<LinkStats> {
    await this.countQuery(userId);
    return this.stats.get(id, userId, period);
  }

  @Get(':id/devices')
  async getDevices(
    @Param('id', { schema: linkIdSchema }) id: number,
    @CurrentUser('id') userId: number,
  ): Promise<LinkDevices> {
    await this.countQuery(userId);
    return this.devices.list(id, userId);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: linkIdSchema }) id: number,
    @Body({ schema: updateLinkSchema }) body: UpdateLink,
    @CurrentUser('id') userId: number,
  ): Promise<Link> {
    return this.links.update(id, userId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', { schema: linkIdSchema }) id: number,
    @CurrentUser('id') userId: number,
  ): Promise<void> {
    return this.links.remove(id, userId);
  }

  private countQuery(userId: number): Promise<void> {
    return this.count(
      `query-link:${userId}`,
      minutes(1),
      QUERIES_PER_MINUTE,
      'Muitas consultas em pouco tempo. Espere 1 minuto e tente de novo',
    );
  }

  /** Depois da validação: um pedido inválido não gasta o limite. */
  private async count(
    key: string,
    ttl: number,
    limit: number,
    message: string,
  ): Promise<void> {
    const { isBlocked } = await this.attempts.increment(
      key,
      ttl,
      limit,
      0,
      'link',
    );
    if (isBlocked) throw new ThrottlerException(message);
  }
}
