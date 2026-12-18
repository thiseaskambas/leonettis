import type {
  Listing,
  ListingImage,
  ListingVideo,
  PublicAddress,
} from './listing.types';

// Keep the public result type in sync with the MongoDB inclusion projection.
const publicFields = {
  title: 1,
  description: 1,
  slug: 1,
  listingType: 1,
  category: 1,
  propertyType: 1,
  propertyTypes: 1,
  price: 1,
  bedrooms: 1,
  bathrooms: 1,
  squareMetersInterior: 1,
  squareMetersOutdoor: 1,
  squareMetersTotal: 1,
  mainImage: 1,
  features: 1,
  furnishing: 1,
  amenities: 1,
  suitableFor: 1,
  view: 1,
  status: 1,
  condition: 1,
  yearBuilt: 1,
  energyRating: 1,
  availableNow: 1,
  availableUponRequest: 1,
  availableFrom: 1,
  antiparochi: 1,
} satisfies Partial<Record<keyof Listing, 1>>;

export const publicListingProjection = {
  _id: 0,
  ...publicFields,
  'address.city': 1,
  'address.region': 1,
  'address.state': 1,
  'images.url': 1,
  'images.name': 1,
  'images.description': 1,
  'videos.url': 1,
  'videos.name': 1,
  'videos.description': 1,
  'videos.contentType': 1,
} as const;

export interface PublicListing extends Pick<
  Listing,
  keyof typeof publicFields
> {
  address: PublicAddress;
  images?: Pick<ListingImage, 'url' | 'name' | 'description'>[];
  videos?: Pick<ListingVideo, 'url' | 'name' | 'description' | 'contentType'>[];
}

export interface LocalizedPublicListing extends Omit<
  PublicListing,
  'title' | 'description'
> {
  title: string;
  description?: string;
}
