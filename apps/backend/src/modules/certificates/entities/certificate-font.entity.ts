
import {
    Column,
    Entity,
    Index,
    PrimaryGeneratedColumn,
} from 'typeorm';

@Entity({ name: 'certificate_font_library' })
@Index(
    'UQ_certificate_font_family_style',
    ['family', 'style'],
    { unique: true },
)
export class CertificateFont {
    @PrimaryGeneratedColumn({ name: 'font_id', type: 'integer' })
    fontId: number;

    @Column({ name: 'family', type: 'varchar', length: 100 })
    family: string;

    @Column({
        name: 'style',
        type: 'varchar',
        length: 30,
        default: 'normal',
    })
    style: 'normal' | 'bold' | 'italic' | 'bold_italic';

    @Column({ name: 'display_name', type: 'varchar', length: 150 })
    displayName: string;

    @Column({ name: 'storage_path', type: 'text' })
    storagePath: string;

    @Column({ name: 'is_builtin', type: 'boolean', default: true })
    isBuiltin: boolean;

    @Column({ name: 'is_active', type: 'boolean', default: true })
    isActive: boolean;
}
