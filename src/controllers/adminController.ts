import { Response } from "express";

import { prisma } from "../config/prisma";
import { AuthRequest } from "../types/auth";

const getAdminCount = async (): Promise<number> =>
  prisma.users.count({
    where: {
      role: "ADMIN",
    },
  });

export const getAllUsers = async (_req: AuthRequest, res: Response) => {
  const users = await prisma.users.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      created_at: true,
    },
    orderBy: {
      id: "desc",
    },
  });

  return res.json({ users });
};

export const updateUserRole = async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const { role } = req.body;

  if (!req.user) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  if (!userId || Number.isNaN(userId)) {
    return res.status(400).json({
      message: "Invalid user id",
    });
  }

  if (role !== "ADMIN" && role !== "USER") {
    return res.status(400).json({
      message: "Role must be ADMIN or USER",
    });
  }

  const existingUser = await prisma.users.findUnique({
    where: { id: userId },
  });

  if (!existingUser) {
    return res.status(404).json({
      message: "User not found",
    });
  }

  if (existingUser.role === "ADMIN" && role === "USER") {
    const adminCount = await getAdminCount();

    if (adminCount <= 1) {
      return res.status(400).json({
        message: "Cannot demote the last admin",
      });
    }
  }

  const updatedUser = await prisma.users.update({
    where: { id: userId },
    data: { role },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      created_at: true,
    },
  });

  return res.json({
    message: "User role updated successfully",
    user: updatedUser,
  });
};

export const deleteAnyUser = async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);

  if (!req.user) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  if (!userId || Number.isNaN(userId)) {
    return res.status(400).json({ message: "Invalid user id" });
  }

  if (req.user.id === userId) {
    return res.status(400).json({
      message: "You cannot delete your own account from the admin panel",
    });
  }

  const existingUser = await prisma.users.findUnique({
    where: { id: userId },
  });

  if (!existingUser) {
    return res.status(404).json({ message: "User not found" });
  }

  if (existingUser.role === "ADMIN") {
    const adminCount = await getAdminCount();

    if (adminCount <= 1) {
      return res.status(400).json({
        message: "Cannot delete the last admin",
      });
    }
  }

  await prisma.users.delete({
    where: { id: userId },
  });

  return res.json({
    message: "User deleted successfully",
  });
};
