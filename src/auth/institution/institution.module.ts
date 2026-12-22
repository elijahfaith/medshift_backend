import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { jwtSecret } from '../../common/config/env';
import {
  Institution,
  InstitutionSchema,
} from '../../auth/institution/schemas/institution.schema';
import { InstitutionAuthController } from './institution.controller';
import { InstitutionAuthService } from './institution.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Institution.name, schema: InstitutionSchema },
    ]),
    JwtModule.register({
      secret: jwtSecret(),
      signOptions: { expiresIn: '7d' },
    }),
  ],
  controllers: [InstitutionAuthController],
  providers: [InstitutionAuthService],
})
export class InstitutionAuthModule {}
