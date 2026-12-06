import apiClient from './api';
import { Product } from '../types';
import { parsePrice } from '../utils/formatPrice';

// Helper function to get proper image URL
const getImageUrl = (product: any): string => {
  // Backend is now handling image mapping, so just return the image_url as-is
  if (product.image_url) {
    return product.image_url;
  }
  
  // Default fallback
  return '/product-images/placeholder.jpg';
};

const mapProduct = (product: any, isWrapped = false): Product => ({
  id: product.id,
  name: product.name,
  description: product.description,
  price: parsePrice(product.price),
  originalPrice: isWrapped
    ? (product.compare_price ? parsePrice(product.compare_price) : undefined)
    : (product.originalPrice ? parsePrice(product.originalPrice) : undefined),
  imageUrl: isWrapped ? product.image_url : getImageUrl(product),
  category: isWrapped ? product.category : (product.category || product.category_id),
  brand: product.brand,
  inventory: isWrapped ? (product.inventory_quantity || 0) : (product.inventory_quantity || product.inventory || 0),
  rating: isWrapped ? (product.rating || 4.5) : product.rating,
  reviewCount: isWrapped ? (product.reviewCount || Math.floor(Math.random() * 50) + 10) : product.reviewCount,
  isNew: isWrapped ? product.is_featured : product.new_arrival,
  discountPercentage: product.discountPercentage,
  createdAt: product.created_at,
  updatedAt: product.updated_at,
});

export const productService = {
  getAll: async (): Promise<Product[]> => {
    console.log('[ProductService] Fetching products from:', process.env.REACT_APP_API_URL || 'http://localhost:3003');
    try {
      const response = await apiClient.get('/products');
      const apiResponse = response.data;
      
      // Transform API response to match frontend types
      if (apiResponse.success && apiResponse.data?.products) {
        console.log('[ProductService] Using wrapped response format');
        return apiResponse.data.products.map((product: any) => mapProduct(product, true));
      }
      
      // Fallback for direct array response
      console.log('[ProductService] Using fallback array format');
      return Array.isArray(apiResponse) ? apiResponse.map((product: any) => mapProduct(product)) : [];
    } catch (error: any) {
      console.error('[ProductService] Error fetching products:', error);
      if (error.response) {
        console.error('[ProductService] Response error:', error.response.status, error.response.data);
      }
      throw error;
    }
  },

  getById: async (id: string): Promise<Product> => {
    try {
      const response = await apiClient.get(`/products/${id}`);
      const product = response.data.data || response.data;
      
      // Transform API response to match frontend types
      return {
        ...mapProduct(product),
        images: product.images || [],
      };
    } catch (error: any) {
      console.error('[ProductService] Error fetching product:', error);
      throw error;
    }
  },

  getByCategory: async (category: string): Promise<Product[]> => {
    const response = await apiClient.get(`/products?category=${category}`);
    return response.data;
  },

  search: async (query: string): Promise<Product[]> => {
    const response = await apiClient.get(`/products/search?q=${query}`);
    return response.data;
  },
};