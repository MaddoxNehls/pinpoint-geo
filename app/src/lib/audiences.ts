/**
 * Starting points: audiences described by the places they visit. Keys are
 * Overture place categories (taxonomy.primary). Every preset is editable in
 * the UI — these exist so nobody has to learn a 2,000-term taxonomy to start.
 */
export interface Audience {
  id: string
  name: string
  /** Lower-case noun phrase that reads naturally after a number: "1,240 pet venues". */
  noun: string
  categories: string[]
}

export const AUDIENCES: Audience[] = [
  {
    id: 'pets',
    name: 'Dog and pet owners',
    noun: 'pet venues',
    categories: ['veterinarian', 'pet_groomer', 'pet_store', 'pet_boarding', 'dog_trainer', 'dog_park', 'pet_sitting', 'animal_or_pet_service'],
  },
  {
    id: 'fitness',
    name: 'Fitness regulars',
    noun: 'fitness venues',
    categories: ['gym', 'yoga_studio', 'pilates_studio', 'fitness_trainer', 'martial_arts_club', 'boot_camp', 'sport_or_fitness_facility'],
  },
  {
    id: 'parents',
    name: 'Parents of young kids',
    noun: 'family venues',
    categories: [
      'preschool',
      'day_care_preschool',
      'child_care_and_day_care',
      'pediatric_clinic',
      'pediatric_dentistry',
      'toy_store',
      'childrens_clothing_store',
      'playground',
      'kids_recreation_and_party',
      'gymnastics_center',
    ],
  },
  { id: 'students', name: 'College students', noun: 'campus venues', categories: ['college_university', 'campus_building'] },
  {
    id: 'outdoors',
    name: 'Outdoor enthusiasts',
    noun: 'outdoor venues',
    categories: ['outdoor_store', 'bike_store', 'campground', 'hiking_trail', 'hunting_and_fishing_store', 'mountain_bike_trail'],
  },
  {
    id: 'home',
    name: 'Home improvers',
    noun: 'home and garden stores',
    categories: ['hardware_store', 'home_improvement_store', 'nursery_and_gardening_store', 'hardware_home_and_garden_store'],
  },
  { id: 'remote', name: 'Remote workers', noun: 'coffee shops and coworking spaces', categories: ['coffee_shop', 'coworking_space'] },
  { id: 'craft', name: 'Craft drinkers', noun: 'breweries and wine venues', categories: ['brewery', 'winery', 'wine_bar'] },
  { id: 'wellness', name: 'Health-food shoppers', noun: 'health-food venues', categories: ['health_food_store', 'smoothie_juice_bar', 'health_food_restaurant'] },
  { id: 'weddings', name: 'Engaged couples', noun: 'wedding venues', categories: ['bridal_shop', 'wedding_planning', 'jewelry_store'] },
  { id: 'golf', name: 'Golfers', noun: 'golf venues', categories: ['golf_course', 'golf_instructor'] },
  { id: 'gamers', name: 'Gamers and collectors', noun: 'game and comic stores', categories: ['video_game_store', 'comic_books_store'] },
]
