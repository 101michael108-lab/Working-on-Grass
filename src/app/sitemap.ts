import { MetadataRoute } from 'next';
import { initializeFirebase } from '@/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { productPageUrl } from '@/lib/courses';
import { getPublishedFieldNotes } from '@/lib/field-notes';
import type { Product } from '@/lib/types';

// Rebuild hourly rather than once per deploy, so new products and Field Notes
// appear without waiting for the next release.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://workingongrass.co.za';
  const { firestore } = initializeFirebase();

  // Fetch all products to include in sitemap
  let productEntries: MetadataRoute.Sitemap = [];
  try {
    const productsSnapshot = await getDocs(collection(firestore, 'products'));
    // Courses live under /training, not /shop. Listing the /shop URL here
    // would put a permanent redirect in the sitemap.
    productEntries = productsSnapshot.docs.map((doc) => ({
      url: `${baseUrl}${productPageUrl({ ...doc.data(), id: doc.id } as Product)}`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
    }));
  } catch (error) {
    console.error("Sitemap: Failed to fetch products", error);
  }

  // Field Notes (editorial articles)
  let fieldNoteEntries: MetadataRoute.Sitemap = [];
  try {
    const notes = await getPublishedFieldNotes();
    fieldNoteEntries = notes.map((n) => ({
      url: `${baseUrl}/field-notes/${n.slug}`,
      lastModified: n.publishedAt,
      changeFrequency: 'monthly',
      priority: 0.6,
    }));
  } catch (error) {
    console.error("Sitemap: Failed to fetch field notes", error);
  }

  const routes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 1,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/consulting`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/grassPro`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/shop`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/training`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/seeds`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/resources`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/field-notes`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.6,
    },
  ];

  return [...routes, ...productEntries, ...fieldNoteEntries];
}
