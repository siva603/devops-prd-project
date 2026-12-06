import { productService } from './productService';
import apiClient from './api';

jest.mock('./api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;

describe('productService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('getAll parses wrapped API product payloads', async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          products: [
            {
              id: '1',
              name: 'Silk Evening Gown',
              description: 'Luxury gown',
              price: '899.99',
              compare_price: '999.99',
              image_url: '/product-images/silk-evening-gown.jpg',
              category: 'Dresses',
              brand: 'Boutique',
              inventory_quantity: 5,
              is_featured: true,
            },
          ],
        },
      },
    });

    const products = await productService.getAll();
    expect(products).toHaveLength(1);
    expect(products[0].price).toBe(899.99);
    expect(products[0].originalPrice).toBe(999.99);
  });

  test('getAll handles array fallback payloads', async () => {
    mockedGet.mockResolvedValueOnce({
      data: [
        {
          id: '2',
          name: 'Cashmere Coat',
          description: 'Warm coat',
          price: '1299.5',
          originalPrice: '1499.5',
          category_id: 'Outerwear',
          inventory: 3,
        },
      ],
    });

    const products = await productService.getAll();
    expect(products).toHaveLength(1);
    expect(products[0].price).toBe(1299.5);
    expect(products[0].originalPrice).toBe(1499.5);
  });

  test('getById transforms a single product', async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        data: {
          id: '3',
          name: 'Leather Handbag',
          description: 'Italian leather',
          price: '649.00',
          category: 'Bags',
        },
      },
    });

    const product = await productService.getById('3');
    expect(product.id).toBe('3');
    expect(product.price).toBe(649);
  });
});
