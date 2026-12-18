import { beforeEach, describe, expect, it, vi } from 'vitest';

const findOne = vi.fn();

vi.mock('../db/mongodb', () => ({
  getListingsCollection: vi.fn(async () => ({
    findOne,
  })),
}));

import { publicListingProjection } from '../definitions/public-listing';
import { getListingBySlug, getLocalizedListing } from './listing-helpers';

describe('getListingBySlug', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('queries only public listings by slug', async () => {
    findOne.mockResolvedValueOnce(null);

    const listing = await getListingBySlug('paused-villa');

    expect(listing).toBeNull();
    expect(findOne).toHaveBeenCalledWith(
      {
        slug: 'paused-villa',
        status: { $exists: true, $nin: [null, 'paused'] },
      },
      { projection: publicListingProjection }
    );
  });
});

it('projects only the three public address fields', () => {
  const addressFields = Object.keys(publicListingProjection).filter((key) =>
    key.startsWith('address')
  );
  expect(addressFields.sort()).toEqual([
    'address.city',
    'address.region',
    'address.state',
  ]);
});

it('rebuilds the public address when localizing a listing with extra fields', () => {
  const area = { city: 'Marpissa', region: 'Paros', state: 'South Aegean' };
  const address = {
    ...area,
    streetName: 'Private Street',
    streetNumber: '17B',
    country: 'Greece',
    zipCode: '84400',
    coordinates: { lat: 37.1, lng: 25.2 },
    privateNote: 'Do not publish',
  };
  const localized = getLocalizedListing(
    {
      address,
      title: { en: 'House', fr: 'Maison', de: 'Haus', it: 'Casa', gr: 'Σπίτι' },
      slug: 'house',
      listingType: 'buy',
      category: ['residential'],
      propertyType: 'house',
    },
    'fr'
  );
  expect(localized.title).toBe('Maison');
  expect(localized.address).toStrictEqual(area);
  expect(address.streetNumber).toBe('17B');
});
