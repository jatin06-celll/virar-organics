import * as adminService from '../services/admin.service.js';
import * as storageService from '../services/storage.service.js';

export async function getProducts(req, res) {
  res.json(await adminService.listAdminProducts(req.query));
}

export async function createProduct(req, res) {
  const result = await adminService.createProduct(req.body);
  res.status(201).json(result);
}

export async function updateProduct(req, res) {
  res.json(await adminService.updateProduct(req.params.id, req.body));
}

export async function adjustProductStock(req, res) {
  res.json(await adminService.adjustProductStock(req.params.id, req.body.delta));
}

export async function deleteProduct(req, res) {
  res.json(await adminService.softDeleteProduct(req.params.id));
}

export async function getCategories(_req, res) {
  res.json(await adminService.listCategories());
}

export async function createCategory(req, res) {
  const result = await adminService.createCategory(req.body.name);
  res.status(201).json(result);
}

export async function updateCategory(req, res) {
  res.json(await adminService.updateCategory(req.params.id, req.body.name));
}

export async function deleteCategory(req, res) {
  res.json(await adminService.deleteCategory(req.params.id));
}

export async function getOrders(req, res) {
  res.json(await adminService.listAdminOrders(req.query));
}

export async function getOrderById(req, res) {
  res.json(await adminService.getAdminOrderById(req.params.id));
}

export async function updateOrderStatus(req, res) {
  res.json(await adminService.updateOrderStatus(req.params.id, req.body.status));
}

export async function getDashboard(_req, res) {
  res.json(await adminService.getDashboardStats());
}

export async function createUser(req, res) {
  const result = await adminService.createSalesUser(req.body);
  res.status(201).json(result);
}

export async function uploadProductImage(req, res) {
  const result = await storageService.uploadProductImage({
    buffer: req.body,
    contentType: req.headers['content-type'],
  });
  res.status(201).json(result);
}
