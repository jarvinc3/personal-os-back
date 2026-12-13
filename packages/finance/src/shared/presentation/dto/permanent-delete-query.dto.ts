import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

/**
 * `permanent=true` borra sin guardar snapshot en la papelera: no hay deshacer
 * ni entrada nueva en la lista de borrados. Sin la marca, el borrado se guarda
 * y se puede restaurar como hasta ahora.
 */
export class PermanentDeleteQueryDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Borra sin guardar la entrada en la papelera. No se puede deshacer.',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  permanent?: boolean;
}
