import discord

TOKEN = "MTUyMDg4Mzg3Nzk5NDgyNzk1Nw.GGhstS.NWvR2sHeKvWYvpK26-SEDjYJ7igukmNul7rGi8"
GUILD_ID = 123456789012345678  # Remplace par l'ID du serveur

intents = discord.Intents.default()
client = discord.Client(intents=intents)

@client.event
async def on_ready():
    print(f"Connecté en tant que {client.user}")

    guild = client.get_guild(GUILD_ID)

    if guild is None:
        try:
            guild = await client.fetch_guild(GUILD_ID)
        except discord.NotFound:
            print("Serveur introuvable.")
        except discord.Forbidden:
            print("Impossible d'accéder à ce serveur.")
        else:
            await guild.leave()
            print("Le bot a quitté le serveur.")
    else:
        await guild.leave()
        print("Le bot a quitté le serveur.")

    await client.close()

client.run(TOKEN)