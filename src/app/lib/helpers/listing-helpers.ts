import { Locale } from '@/i18n/routing';

import { getListingsCollection } from '../db/mongodb';
import type { Listing } from '../definitions/listing.types';
import {
  type LocalizedPublicListing,
  type PublicListing,
  publicListingProjection,
} from '../definitions/public-listing';
import { buildPublicListingStatusQuery } from './listing-status-helpers';

export async function getListingBySlug(
  slug: string
): Promise<PublicListing | null> {
  const collection = await getListingsCollection();
  return collection.findOne<PublicListing>(
    { slug, status: buildPublicListingStatusQuery() },
    { projection: publicListingProjection }
  );
}

export async function getListingById(id: string): Promise<Listing | null> {
  const collection = await getListingsCollection();
  return await collection.findOne({ id }, { projection: { _id: 0 } });
}

export function getLocalizedListing(
  listing: PublicListing,
  locale: Locale
): LocalizedPublicListing {
  // Rebuild the address even if a caller supplies a full admin listing.
  const { city = '', region, state } = listing.address ?? {};
  return {
    ...listing,
    address: { city, region, state },
    title: listing.title[locale] ?? listing.title.en,
    description: listing.description?.[locale] ?? listing.description?.en,
  };
}
