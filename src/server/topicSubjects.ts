/**
 * Which subject tags of the Federal Register and of GAO belong to each official policy
 * area of Congress. The three lists share few names and no published source links them, so
 * this is our own reading of the Library of Congress definitions of the policy areas.
 *
 * Tags about paperwork, places or one-off uses ("Reporting and recordkeeping
 * requirements", "Safety", "Imports") are left out, because they say little about the
 * subject of a rule. `npm run check:data` reports names that no longer exist.
 */
export interface TopicSubjects {
  /** Federal Register subject tags, spelled as published. */
  register: readonly string[];
  /** GAO topics and subject terms, spelled as published. */
  gao: readonly string[];
}

export const TOPIC_SUBJECTS: Readonly<Record<string, TopicSubjects>> = {
  health: {
    // Not "Drug abuse" or "Alcohol abuse": railroads and airlines put those on staff testing rules.
    // Nor "Health professions": visa rules carry it, and health agencies' own rules carry other tags too.
    register: [
      'Health', 'Health care', 'Health facilities', 'Health insurance',
      'Health maintenance organizations (HMO)', 'Health statistics', 'Public health', 'Medicare', 'Medicaid',
      'Medical devices', 'Medical research', 'Drugs', 'Prescription drugs', 'Over-the-counter drugs',
      'Biologics', 'Hospitals', 'Nursing homes', 'Hospice care', 'Home health care', 'Mental health programs',
      'Alcoholism', 'Kidney diseases', 'Emergency medical services',
      'Maternal and child health', 'Family planning', 'Communicable diseases', 'Diseases', 'HIV/AIDS',
      'Immunization', 'Tuberculosis', 'Cancer', 'Blood', 'Human cells and tissue-based products',
      'Grant programs-health', 'Loan programs-health', 'Dental health', 'Smoking', 'Methadone',
      'Peer Review Organizations (PRO)', 'Human research subjects', 'Antibiotics',
    ],
    gao: ['Health Care'],
  },
  taxation: {
    register: ['Income taxes', 'Excise taxes', 'Employment taxes', 'Estate taxes', 'Gift taxes', 'Taxes'],
    gao: ['Tax Policy and Administration'],
  },
  'armed-forces-and-national-security': {
    register: [
      'Armed forces', 'Armed forces reserves', 'Military personnel', 'Military law', 'Military academies',
      'National defense', 'Veterans', 'Classified information', 'Arms and munitions', 'Grant programs-veterans',
      'Loan programs-veterans', 'Defense communications', 'Strategic and critical materials', 'Uniformed Services',
    ],
    gao: ['National Defense', 'Veterans'],
  },
  'international-affairs': {
    register: [
      'Foreign relations', 'Foreign aid', 'Treaties', 'Blocking of assets', 'Foreign officials', 'Foreign Service',
      'International organizations', 'Humanitarian aid', 'Cultural exchange programs', 'Specially Designated Nationals',
      'Hostages', 'Foreign claims', 'International boundaries',
    ],
    gao: ['International Affairs'],
  },
  'government-operations-and-politics': {
    register: [
      'Government employees', 'Government procurement', 'Government contracts', 'Government property',
      'Government property management', 'Federal buildings and facilities', 'Freedom of information', 'Archives and records',
      'Organization and functions (Government agencies)', 'Authority delegations (Government agencies)', 'Sunshine Act',
      'Elections', 'Campaign funds', 'Political candidates', 'Political committees and parties', 'Lobbying',
      'Political activities (Government employees)', 'Surplus Government property', 'Advisory committees', 'Census data',
    ],
    gao: ['Government Operations', 'Human Capital', 'Auditing and Financial Management', 'Information Management'],
  },
  congress: { register: [], gao: [] },
  'crime-and-law-enforcement': {
    register: [
      'Law enforcement', 'Law enforcement officers', 'Crime', 'Drug traffic control', 'Prisoners', 'Prisons',
      'Probation and parole', 'Seizures and forfeitures', 'Juvenile delinquency', 'Domestic violence', 'Search warrants',
      'Victim compensation', 'Wiretapping and electronic surveillance', 'Explosives',
    ],
    gao: ['Justice and Law Enforcement'],
  },
  'public-lands-and-natural-resources': {
    register: [
      'Public lands', 'National forests', 'Forests and forest products', 'Natural resources', 'Wilderness areas',
      'Mineral resources', 'Mineral royalties', 'Grazing lands', 'Range management', 'Rights-of-way', 'Marine resources',
      'Fisheries', 'Coastal zone', 'Historic preservation', 'Surface mining', 'Mines', 'National grasslands',
      'Monuments and memorials', 'Homesteads', 'Seashores', 'Paleontological resources',
    ],
    gao: ['Natural Resources and Environment'],
  },
  'foreign-trade-and-international-finance': {
    register: [
      'Foreign trade', 'Trade agreements', 'Customs duties and inspection', 'Countervailing duties', 'Antidumping',
      'Foreign trade zones', 'Trade adjustment assistance', 'Foreign currencies', 'Foreign investments in United States',
      'Foreign investments in U.S.', 'U.S. investments abroad', 'United States investments abroad', 'Foreign exchange',
      'Caribbean Basin initiative', 'Boycotts',
    ],
    gao: ['International trade', 'Foreign trade agreements', 'Tariffs'],
  },
  education: {
    register: [
      'Education', 'Elementary and secondary education', 'Colleges and universities', 'Schools', 'Students',
      'Student aid', 'Teachers', 'Vocational education', 'Adult education', 'Bilingual education',
      'Education of disadvantaged', 'Education of individuals with disabilities', 'Educational facilities',
      'Educational research', 'Educational study programs', 'Equal educational opportunity', 'Grant programs-education',
      'Loan programs-education', 'Private schools', 'Scholarships and fellowships', 'School construction',
      'Early learning and development',
    ],
    gao: ['Education'],
  },
  'transportation-and-public-works': {
    register: [
      'Transportation', 'Air transportation', 'Aircraft', 'Aviation safety', 'Airports', 'Air carriers', 'Airmen',
      'Air traffic control', 'Airspace', 'Navigation (air)', 'Highway safety', 'Highways and roads', 'Motor carriers',
      'Motor vehicle safety', 'Railroad safety', 'Railroads', 'Mass transportation', 'Hazardous materials transportation',
      'Pipeline safety', 'Maritime carriers', 'Marine safety', 'Bridges', 'Buses', 'Freight', 'Freight forwarders',
      'Grant programs-transportation', 'Loan programs-transportation', 'Intermodal transportation',
      'Space transportation and exploration', 'Vessels',
    ],
    gao: ['Transportation'],
  },
  'finance-and-financial-sector': {
    register: [
      'Banks, banking', 'Securities', 'Brokers', 'Credit', 'Credit unions', 'Savings associations', 'Holding companies',
      'Investment companies', 'Investments', 'Mortgages', 'Commodity futures', 'Swaps', 'Insurance', 'Insurance companies',
      'Flood insurance', 'Bank deposit insurance', 'Electronic funds transfers', 'Currency', 'Foreign banking',
      'Federal home loan banks', 'Government-sponsored enterprises', 'Government securities', 'Qualified financial contracts',
      'Bankruptcy', 'Crowdfunding', 'Life insurance', 'Trusts and trustees',
    ],
    gao: ['Financial Markets and Institutions'],
  },
  immigration: {
    register: [
      'Immigration', 'Aliens', 'Passports and visas', 'Citizenship and naturalization', 'Refugees', 'Migrant labor',
    ],
    gao: ['Immigration', 'Immigration enforcement', 'Border security', 'Asylum'],
  },
  commerce: {
    register: [
      'Consumer protection', 'Small businesses', 'Business and industry', 'Trade practices', 'Antitrust', 'Advertising',
      'Copyright', 'Inventions and patents', 'Trademarks', 'Warranties', 'Loan programs-business', 'Grant programs-business',
      'Minority businesses', 'Household appliances', 'Toys', 'Labeling',
    ],
    gao: ['Business Regulation and Consumer Protection'],
  },
  energy: {
    register: [
      'Energy', 'Energy conservation', 'Electric power', 'Electric utilities', 'Electric power rates', 'Electric power plants',
      'Natural gas', 'Petroleum', 'Oil and gas exploration', 'Oil and gas reserves', 'Pipelines', 'Nuclear energy',
      'Nuclear power plants and reactors', 'Nuclear materials', 'Solar energy', 'Renewable energy', 'Geothermal energy',
      'Coal', 'Gasoline', 'Fuel economy', 'Uranium', 'Grant programs-energy', 'Loan programs-energy', 'Alternative fuel',
      'Oil imports', 'Petroleum allocation',
    ],
    gao: ['Energy'],
  },
  'labor-and-employment': {
    register: [
      'Labor', 'Employment', 'Wages', 'Minimum wages', 'Labor management relations', 'Labor unions',
      'Occupational safety and health', 'Employee benefit plans', 'Pensions', 'Pension insurance', 'Retirement',
      'Unemployment compensation', "Workers' compensation", 'Manpower training programs', 'Mine safety and health',
      'Child labor', 'Grant programs-labor', 'Job Corps', 'Black lung benefits', 'Migrant labor', 'Railroad retirement',
      'Longshore and harbor workers',
    ],
    gao: ['Employment', 'Retirement Security'],
  },
  'agriculture-and-food': {
    register: [
      'Agriculture', 'Agricultural commodities', 'Agricultural research', 'Crop insurance', 'Marketing agreements',
      'Milk marketing orders', 'Price support programs', 'Food additives', 'Food labeling', 'Food grades and standards',
      'Food packaging', 'Foods', 'Food assistance programs', 'Food stamps', 'Supplemental Nutrition Assistance Program',
      'School breakfast and lunch programs', 'Nutrition', 'Meat inspection', 'Meat and meat products',
      'Poultry and poultry products', 'Fruits', 'Vegetables', 'Nuts', 'Plant diseases and pests', 'Livestock',
      'Loan programs-agriculture', 'Grant programs-agriculture', 'Organically produced products', 'Soil conservation',
      'Dairy products', 'Eggs and egg products', 'Biobased products', 'Acreage allotments',
    ],
    gao: ['Agriculture and Food'],
  },
  'environmental-protection': {
    register: [
      'Environmental protection', 'Air pollution control', 'Water pollution control', 'Hazardous waste', 'Hazardous substances',
      'Superfund', 'Greenhouse gases', 'Pesticides and pests', 'Endangered and threatened species', 'Waste treatment and disposal',
      'Environmental impact statements', 'Oil pollution', 'Motor vehicle pollution', 'Recycling', 'Acid rain', 'Noise control',
      'Lead poisoning', 'Grant programs-environmental protection',
    ],
    gao: ['Natural Resources and Environment'],
  },
  'science-technology-communications': {
    register: [
      'Telecommunications', 'Communications', 'Communications common carriers', 'Communications equipment', 'Radio', 'Television',
      'Cable television', 'Telephone', 'Satellites', 'Internet', 'Broadband', 'Computer technology', 'Science and technology',
      'Research', 'Scientific equipment', 'Grant programs-science and technology', 'Grant programs-communications',
      'Loan programs-communications', 'Space transportation and exploration', 'Semiconductor chip products',
    ],
    gao: ['Science and Technology', 'Information Technology', 'Information Security', 'Telecommunications', 'Space'],
  },
  'economics-and-public-finance': {
    register: ['Economic statistics', 'Government securities', 'Revenue sharing', 'Price controls'],
    gao: ['Budget and Spending'],
  },
  'emergency-management': {
    register: [
      'Disaster assistance', 'Emergency preparedness', 'Civil defense', 'Flood insurance', 'Flood plains', 'Flood control',
      'Firefighters', 'Fire prevention', 'Critical infrastructure', 'Emergency powers',
    ],
    gao: ['Homeland Security'],
  },
  'housing-and-community-development': {
    register: [
      'Housing', 'Fair housing', 'Public housing', 'Low and moderate income housing', 'Rent subsidies', 'Mortgage insurance',
      'Manufactured homes', 'Housing standards', 'Community development', 'Community development block grants', 'Homeless',
      'Grant programs-housing and community development', 'Loan programs-housing and community development',
      'Home improvement', 'Urban renewal', 'Community facilities', 'Condominiums',
    ],
    gao: ['Housing', 'Economic Development'],
  },
  'social-welfare': {
    register: [
      'Social security', 'Supplemental Security Income (SSI)', 'Old-age, Survivors and Disability Insurance',
      'Disability benefits', 'Public assistance programs', 'Aid to Families with Dependent Children', 'Aged',
      'Individuals with disabilities', 'Grant programs-social programs', 'Vocational rehabilitation', 'Volunteers',
      'Community action programs',
    ],
    gao: ['Worker and Family Assistance'],
  },
  'native-americans': {
    register: [
      'Indians', 'Indians-lands', 'Indians-tribal government', 'Indians-education', 'Indians-law', 'Indians-claims',
      'Indians-business and finance', 'Indians-arts and crafts', 'Indians-judgment funds', 'Grant programs-Indians',
      'Loan programs-Indians', 'Hawaiian Natives',
    ],
    gao: ['Native Americans', 'Indian affairs legislation', 'Tribal governments'],
  },
  law: {
    register: ['Courts', 'Lawyers', 'Legal services', 'Equal access to justice', 'Claims'],
    gao: [],
  },
  'civil-rights-and-liberties-minority-issues': {
    register: [
      'Civil rights', 'Equal employment opportunity', 'Sex discrimination', 'Religious discrimination',
      'Marital status discrimination', 'Political affiliation discrimination', 'Fair housing', 'Voting rights', 'Privacy',
      'Equal educational opportunity',
    ],
    gao: ['Equal Opportunity'],
  },
  'water-resources-development': {
    register: [
      'Water resources', 'Water supply', 'Waterways', 'Navigation (water)', 'Harbors', 'Dams', 'Flood control', 'Reclamation',
      'Reservoirs', 'Irrigation', 'Watersheds', 'Rivers',
    ],
    gao: ['Water resources development', 'Water resources conservation'],
  },
  families: {
    register: [
      'Child welfare', 'Child support', 'Adoption and foster care', 'Day care', 'Domestic violence', 'Alimony',
      'Infants and children', 'Youth',
    ],
    gao: ['Child welfare', 'Foster care', 'Child care programs', 'Child support payments'],
  },
  'sports-and-recreation': {
    register: ['Recreation and recreation areas', 'Sports', 'Hunting', 'Gambling', 'Grant programs-recreation'],
    gao: ['Recreation areas', 'Sports'],
  },
  'arts-culture-religion': {
    register: ['Museums', 'Libraries', 'Music', 'Cultural exchange programs', 'Arts and crafts', 'Historic preservation'],
    gao: ['Museums', 'Arts'],
  },
  animals: {
    register: [
      'Animals', 'Animal welfare', 'Animal diseases', 'Animal drugs', 'Wildlife', 'Wildlife refuges', 'Marine mammals',
      'Endangered and threatened species', 'Hunting', 'Fish', 'Horses', 'Pets', 'Livestock', 'Veterinarians', 'Bison',
      'Animal biologics',
    ],
    gao: ['Wildlife conservation', 'Endangered species', 'Animal diseases', 'Animals'],
  },
  'social-sciences-and-history': {
    register: ['Archives and records', 'Historical records', 'Historic preservation', 'Census data'],
    gao: [],
  },
};
