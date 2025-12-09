import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertPlayerSchema, insertLeaderboardEntrySchema } from "@shared/schema";
import { shopItems } from "@shared/gameData";
import { z } from "zod";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  // Login or create player
  app.post("/api/players/login", async (req, res) => {
    try {
      const { username } = insertPlayerSchema.parse(req.body);
      
      let player = await storage.getPlayerByUsername(username);
      
      if (!player) {
        player = await storage.createPlayer({ username });
      }
      
      res.json(player);
    } catch (error) {
      console.error("Login error:", error);
      res.status(400).json({ error: "Invalid username" });
    }
  });

  // Get player by ID
  app.get("/api/players/:id", async (req, res) => {
    try {
      const player = await storage.getPlayer(req.params.id);
      
      if (!player) {
        return res.status(404).json({ error: "Player not found" });
      }
      
      res.json(player);
    } catch (error) {
      console.error("Get player error:", error);
      res.status(500).json({ error: "Failed to get player" });
    }
  });

  // Purchase item or avatar
  app.post("/api/players/:id/purchase", async (req, res) => {
    try {
      const purchaseSchema = z.object({
        itemId: z.string(),
        type: z.enum(["item", "avatar"]),
      });
      
      const { itemId, type } = purchaseSchema.parse(req.body);
      const player = await storage.getPlayer(req.params.id);
      
      if (!player) {
        return res.status(404).json({ error: "Player not found" });
      }
      
      const item = shopItems.find(i => i.id === itemId);
      
      if (!item) {
        return res.status(404).json({ error: "Item not found" });
      }
      
      if (player.money < item.price) {
        return res.status(400).json({ error: "Not enough money" });
      }
      
      const alreadyOwned = type === "avatar" 
        ? player.ownedAvatars.includes(itemId)
        : player.ownedItems.includes(itemId);
        
      if (alreadyOwned) {
        return res.status(400).json({ error: "Already owned" });
      }
      
      const updates: any = {
        money: player.money - item.price,
      };
      
      if (type === "avatar") {
        updates.ownedAvatars = [...player.ownedAvatars, itemId];
      } else {
        updates.ownedItems = [...player.ownedItems, itemId];
      }
      
      const updatedPlayer = await storage.updatePlayer(req.params.id, updates);
      res.json(updatedPlayer);
    } catch (error) {
      console.error("Purchase error:", error);
      res.status(400).json({ error: "Purchase failed" });
    }
  });

  // Equip avatar - accepts avatarId (e.g., "avatar-shield") and stores the icon name
  app.post("/api/players/:id/avatar", async (req, res) => {
    try {
      const { avatarId } = z.object({ avatarId: z.string() }).parse(req.body);
      const player = await storage.getPlayer(req.params.id);
      
      if (!player) {
        return res.status(404).json({ error: "Player not found" });
      }
      
      // Default avatar "user" is always available
      if (avatarId === "user") {
        const updatedPlayer = await storage.updatePlayer(req.params.id, {
          avatarIcon: "user",
        });
        return res.json(updatedPlayer);
      }
      
      // Check if player owns this avatar
      if (!player.ownedAvatars.includes(avatarId)) {
        return res.status(400).json({ error: "Avatar not owned" });
      }
      
      // Find the avatar item to get its icon
      const avatarItem = shopItems.find(i => i.id === avatarId && i.type === "avatar");
      
      if (!avatarItem) {
        return res.status(404).json({ error: "Avatar not found" });
      }
      
      const updatedPlayer = await storage.updatePlayer(req.params.id, {
        avatarIcon: avatarItem.icon,
      });
      
      res.json(updatedPlayer);
    } catch (error) {
      console.error("Equip avatar error:", error);
      res.status(400).json({ error: "Failed to equip avatar" });
    }
  });

  // Save game score
  app.post("/api/players/:id/score", async (req, res) => {
    try {
      const scoreSchema = z.object({
        score: z.number(),
        money: z.number(),
        level: z.number(),
      });
      
      const { score, money, level } = scoreSchema.parse(req.body);
      const player = await storage.getPlayer(req.params.id);
      
      if (!player) {
        return res.status(404).json({ error: "Player not found" });
      }
      
      const isNewHighScore = score > player.highScore;
      
      const updates: any = {
        money: player.money + money,
        totalGamesPlayed: player.totalGamesPlayed + 1,
      };
      
      if (isNewHighScore) {
        updates.highScore = score;
      }
      
      await storage.updatePlayer(req.params.id, updates);
      
      await storage.addLeaderboardEntry({
        playerId: player.id,
        playerName: player.username,
        score,
        level,
      });
      
      res.json({ isNewHighScore, score, money });
    } catch (error) {
      console.error("Save score error:", error);
      res.status(400).json({ error: "Failed to save score" });
    }
  });

  // Get leaderboard
  app.get("/api/leaderboard", async (req, res) => {
    try {
      const leaderboard = await storage.getLeaderboard(10);
      res.json(leaderboard);
    } catch (error) {
      console.error("Leaderboard error:", error);
      res.status(500).json({ error: "Failed to get leaderboard" });
    }
  });

  return httpServer;
}
