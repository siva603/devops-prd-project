import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import Home from './Home/Home';
import Products from './Products/Products';
import ProductDetail from './ProductDetail/ProductDetail';
import Orders from './Orders/Orders';
import Cart from './Cart/Cart';
import Login from './Login/Login';
import Register from './Register/Register';
import { productService } from '../services/productService';
import { orderService } from '../services/orderService';
import { authService } from '../services/authService';

const mockNavigate = jest.fn();
const mockLogin = jest.fn();

const mockSampleProduct = {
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

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ id: 'p1' }),
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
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

jest.mock('../services/authService', () => ({
  authService: {
    register: jest.fn(),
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
    login: mockLogin,
    clearError: jest.fn(),
  }),
}));

jest.mock('../contexts/CartContext', () => ({
  useCart: () => ({
    items: [{ ...mockSampleProduct, quantity: 1 }],
    total: 899.99,
    itemCount: 1,
    addItem: jest.fn(),
    removeItem: jest.fn(),
    updateQuantity: jest.fn(),
    clearCart: jest.fn(),
  }),
}));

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
      product: mockSampleProduct,
    },
  ],
};

describe('Frontend Page Smoke & New-Code Coverage', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    mockLogin.mockResolvedValue(undefined);
    (productService.getAll as jest.Mock).mockResolvedValue([mockSampleProduct]);
    (productService.getById as jest.Mock).mockResolvedValue(mockSampleProduct);
    (orderService.getUserOrders as jest.Mock).mockResolvedValue([sampleOrder]);
    (authService.register as jest.Mock).mockResolvedValue({});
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

  test('navigates to /products when ProductDetail fails to load', async () => {
    (productService.getById as jest.Mock).mockRejectedValueOnce(new Error('not found'));
    render(<ProductDetail />);
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/products'));
  });

  test('renders Orders page and formats order totals', async () => {
    render(<Orders />);
    await waitFor(() => expect(screen.getByText('$899.99')).toBeInTheDocument());
  });

  test('renders Cart page and navigates on checkout', () => {
    render(<Cart />);
    fireEvent.click(screen.getByRole('button', { name: /proceed to checkout/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/checkout');
  });

  test('renders Login page and handles sign-in navigation', async () => {
    render(<Login />);
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/'));
  });

  test('renders Register page and navigates to /login on submit', async () => {
    const { container } = render(<Register />);
    expect(screen.getAllByText('Personal Information').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Lovelace' } });
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'ada@boutique.com' } });
    fireEvent.change(container.querySelector('#password') as Element, { target: { value: 'Password123!' } });
    fireEvent.change(container.querySelector('#confirmPassword') as Element, { target: { value: 'Password123!' } });
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    fireEvent.click(container.querySelector('input[name="agreeToTerms"]') as Element);
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/login'));
  });
});
