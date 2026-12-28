import { ApiProperty } from '@nestjs/swagger';
import {
  INSTITUTION_CATALOG_SUBTYPES,
  INSTITUTION_CATALOG_TYPES,
  type InstitutionCatalogSubtype,
  type InstitutionCatalogType,
} from '@personal-os/contracts';

export class InstitutionCatalogEntryResponseDto {
  @ApiProperty({ example: 'banreservas' })
  id!: string;

  @ApiProperty({ example: 'Banco de Reservas de la República Dominicana' })
  name!: string;

  @ApiProperty({ example: 'Banreservas' })
  shortName!: string;

  @ApiProperty({
    enum: INSTITUTION_CATALOG_TYPES,
    example: 'bank',
    description:
      'Tipo de institución de la API (bank | credit_union | digital_wallet | broker).',
  })
  type!: InstitutionCatalogType;

  @ApiProperty({
    enum: INSTITUTION_CATALOG_SUBTYPES,
    example: 'banco',
    description: 'Subtipo detallado del catálogo.',
  })
  subtype!: InstitutionCatalogSubtype;

  @ApiProperty({ example: 'DO' })
  country!: string;

  @ApiProperty({ nullable: true, type: String, example: 'banreservas.com' })
  domain!: string | null;

  @ApiProperty({
    type: [String],
    example: ['banreservas.com', 'banreservas.com.do'],
  })
  emailDomains!: string[];

  @ApiProperty({
    type: [String],
    example: ['banreservas', 'banco de reservas'],
  })
  matchAliases!: string[];

  @ApiProperty({
    example: true,
    description:
      'Si emailDomains también reconoce subdominios. BHD solo acepta bhd.com.do exacto.',
  })
  emailSubdomains!: boolean;

  @ApiProperty({ nullable: true, type: String, example: '#C8102E' })
  color!: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'SIVAF-006' })
  simvRegistration!: string | null;

  @ApiProperty({ nullable: true, type: String })
  notes!: string | null;
}
