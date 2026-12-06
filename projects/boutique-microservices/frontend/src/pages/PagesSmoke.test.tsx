import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import Home from './Home/Home';
import Products from './Products/Products';
import ProductDetail from './ProductDetail/ProductDetail';
import Orders from './Orders/Orders';
import { productService } from '../services/productService';
import { orderService } from '../services/orderService';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ id: 'p1' }),
}));

jest.mock('../services/productService', () => ({
  productService: {
    getAll: jest.fn(),
    getById: jest.fn(),
  },
}));

jest.mock('../services/orderService', () => ({
  orderService: {
    getUserOrders: jest.fn(),
  },
}));

jest.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      email: 'shopper@boutique.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      role: 'customer',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    isAuthenticated: true,
    loading: false,
    error: null,
  }),
}));

jest.mock('../contexts/CartContext', () => ({
  useCart: () => ({
    items: [],
    total: 0,
    itemCount: 0,
    addItem: jest.fn(),
  }),
}));

const sampleProduct = {
  id: 'p1',
  name: 'Silk Evening Gown',
  description: 'Hand-tailored silk gown',
  price: 899.99,
  originalPrice: 1099.99,
  imageUrl: '/product-images/silk-evening-gown.jpg',
  category: 'Dresses',
  brand: 'Boutique',
  inventory: 5,
  rating: 4.8,
  reviewCount: 15,
  isNew: true,
  discountPercentage: 18,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  images: [],
};

const sampleOrder = {
  id: 'ord-12345678',
  userId: 'u1',
  status: 'delivered' as const,
  totalAmount: 899.99,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
  shippingAddress: {
    street: '100 Fashion Ave',
    city: 'New York',
    state: 'NY',
    zipCode: '10001',
    country: 'USA',
  },
  items: [
    {
      id: 'item-1',
      productId: 'p1',
      quantity: 2,
      price: 449.99,
      product: sampleProduct,
    },
  ],
};

describe('Frontend Page Smoke & New-Code Coverage', () => {
  beforeEach(() => {
    (productService.getAll as jest.Mock).mockResolvedValue([sampleProduct]);
    (productService.getById as jest.Mock).mockResolvedValue(sampleProduct);
    (orderService.getUserOrders as jest.Mock).mockResolvedValue([sampleOrder]);
  });

  test('renders Home page and loads featured products', async () => {
    render(<Home />);
    await waitFor(() => expect(screen.getByText('Silk Evening Gown')).toBeInTheDocument());
  });

  test('renders Products page and loads catalog', async () => {
    render(<Products />);
    await waitFor(() => expect(screen.getByText('Silk Evening Gown')).toBeInTheDocument());
  });

  test('renders ProductDetail page and formats price', async () => {
    render(<ProductDetail />);
    await waitFor(() => expect(screen.getByText('$899.99')).toBeInTheDocument());
  });

  test('renders Orders page and formats order totals', async () => {
    render(<Orders />);
    await waitFor(() => expect(screen.getByText('$899.99')).toBeInTheDocument());
  });
});
