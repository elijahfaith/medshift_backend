import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import {
  CreateReviewDto,
  ReviewQueryDto,
  UpdateReviewDto,
} from './dto/review.dto';
import { ReviewService } from './review.service';

@Controller('review')
export class ReviewController {
  constructor(private readonly service: ReviewService) {}

  @Auth('user', 'institution')
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: CreateReviewDto) {
    return this.service.createReview(actor, dto);
  }

  @Auth()
  @Get('user/:id')
  byUser(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Query() query: ReviewQueryDto,
  ) {
    return this.service.getReviewsByUser(actor, id, query);
  }

  @Auth('user', 'institution')
  @Put(':id')
  update(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateReviewDto,
  ) {
    return this.service.updateReview(actor, id, dto);
  }
}
