import { IsOptional, IsInt, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}

export async function paginate<T>(
  query: PaginationQueryDto,
  find: (skip: number, limit: number) => Promise<T[]>,
  count: () => Promise<number>,
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 10;
  const [data, total] = await Promise.all([
    find((page - 1) * limit, limit),
    count(),
  ]);
  return { data, total, page, lastPage: Math.ceil(total / limit) };
}
