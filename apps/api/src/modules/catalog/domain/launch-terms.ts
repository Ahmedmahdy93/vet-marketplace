import type { TermKind, TranslationInput } from './term.js';

/**
 * The terms the first release starts with: the nine launch categories of the spec ("Catalog"),
 * the species products are tagged with, and the pack units the supplier's sheet uses. Loaded once
 * by an admin through the normal use case, so events and the audit log see them; staff add,
 * rename and reorder freely afterwards, and a second load changes nothing.
 */
export interface LaunchTerm {
  readonly kind: TermKind;
  /** Species and pack units: the code; categories: the English slug, which finds an earlier load. */
  readonly key: string;
  readonly position?: number;
  readonly translations: Readonly<Record<string, TranslationInput>>;
}

function category(
  position: number,
  key: string,
  ar: [name: string, description: string],
  en: [name: string, description: string],
): LaunchTerm {
  return {
    kind: 'category',
    key,
    position,
    translations: {
      ar: { name: ar[0], description: ar[1] },
      en: { name: en[0], description: en[1], slug: key },
    },
  };
}

function coded(kind: 'species' | 'pack_unit', code: string, ar: string, en: string): LaunchTerm {
  return { kind, key: code, translations: { ar: { name: ar }, en: { name: en } } };
}

export const LAUNCH_TERMS: readonly LaunchTerm[] = [
  category(
    1,
    'supplements-and-vitamins',
    ['المكملات الغذائية والفيتامينات', 'مكملات غذائية وفيتامينات ومعادن للحيوانات.'],
    ['Supplements and vitamins', 'Nutritional supplements, vitamins and minerals.'],
  ),
  category(
    2,
    'over-the-counter-care',
    [
      'العناية بدون وصفة',
      'طاردات الديدان، ومكافحة البراغيث والقراد، والعناية بالجروح والأذن والعين.',
    ],
    ['Over-the-counter care', 'Dewormers, flea and tick control, wound care, ear and eye care.'],
  ),
  category(
    3,
    'clinic-consumables',
    ['مستهلكات العيادة', 'محاقن وإبر وقفازات وضمادات وخيوط جراحية.'],
    ['Clinic consumables', 'Syringes, needles, gloves, bandages and sutures.'],
  ),
  category(
    4,
    'surgical-instruments',
    ['الأدوات الجراحية', 'مشارط وملاقط ومقصات وأدوات جراحية أخرى.'],
    ['Surgical instruments', 'Scalpels, forceps, scissors and other instruments.'],
  ),
  category(
    5,
    'diagnostics-and-test-kits',
    ['التشخيص وأطقم الاختبار', 'اختبارات سريعة ومستلزمات تشخيص.'],
    ['Diagnostics and test kits', 'Rapid tests and diagnostic supplies.'],
  ),
  category(
    6,
    'clinic-equipment',
    ['أجهزة العيادة', 'أجهزة ومعدات للعيادات والمختبرات.'],
    ['Clinic equipment', 'Devices and equipment for clinics and labs.'],
  ),
  category(
    7,
    'grooming-and-hygiene',
    ['التجميل والنظافة', 'شامبو وأدوات تجميل ومستلزمات نظافة.'],
    ['Grooming and hygiene', 'Shampoos, grooming tools and hygiene products.'],
  ),
  category(
    8,
    'pet-food-and-therapeutic-diets',
    [
      'أغذية الحيوانات الأليفة والأنظمة الغذائية العلاجية',
      'أغذية جافة ورطبة وأنظمة غذائية علاجية.',
    ],
    ['Pet food and therapeutic diets', 'Dry and wet food and veterinary diets.'],
  ),
  category(
    9,
    'pet-accessories',
    ['مستلزمات الحيوانات الأليفة', 'أطواق وأقفاص وأوعية ومستلزمات أخرى.'],
    ['Pet accessories', 'Collars, carriers, bowls and other accessories.'],
  ),
  coded('species', 'dog', 'كلاب', 'Dogs'),
  coded('species', 'cat', 'قطط', 'Cats'),
  coded('species', 'cattle', 'أبقار', 'Cattle'),
  coded('species', 'buffalo', 'جاموس', 'Buffaloes'),
  coded('species', 'sheep', 'أغنام', 'Sheep'),
  coded('species', 'goat', 'ماعز', 'Goats'),
  coded('species', 'horse', 'خيول', 'Horses'),
  coded('species', 'camel', 'إبل', 'Camels'),
  coded('species', 'poultry', 'دواجن', 'Poultry'),
  coded('species', 'rabbit', 'أرانب', 'Rabbits'),
  coded('species', 'bird', 'طيور', 'Birds'),
  coded('species', 'fish', 'أسماك', 'Fish'),
  coded('pack_unit', 'piece', 'قطعة', 'Piece'),
  coded('pack_unit', 'box', 'علبة', 'Box'),
  coded('pack_unit', 'pack', 'عبوة', 'Pack'),
  coded('pack_unit', 'bottle', 'زجاجة', 'Bottle'),
  coded('pack_unit', 'vial', 'فيال', 'Vial'),
  coded('pack_unit', 'ampoule', 'أمبول', 'Ampoule'),
  coded('pack_unit', 'sachet', 'كيس', 'Sachet'),
  coded('pack_unit', 'tube', 'أنبوب', 'Tube'),
  coded('pack_unit', 'bag', 'شيكارة', 'Bag'),
  coded('pack_unit', 'tablet', 'قرص', 'Tablet'),
  coded('pack_unit', 'capsule', 'كبسولة', 'Capsule'),
  coded('pack_unit', 'dose', 'جرعة', 'Dose'),
  coded('pack_unit', 'g', 'جم', 'g'),
  coded('pack_unit', 'kg', 'كجم', 'kg'),
  coded('pack_unit', 'ml', 'مل', 'ml'),
  coded('pack_unit', 'l', 'لتر', 'L'),
];
