import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class BroadcastDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  title: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(500)
  body: string;

  @IsIn(['all', 'users', 'institutions'])
  audience: 'all' | 'users' | 'institutions';
}
