import discord

TOKEN = "MTUyMDg4Mzg3Nzk5NDgyNzk1Nw.GGhstS.NWvR2sHeKvWYvpK26-SEDjYJ7igukmNul7rGi8"

client = discord.Client(intents=discord.Intents.default())

@client.event
async def on_ready():
    for guild in client.guilds:
        print(f"{guild.name} - {guild.id}")
    await client.close()

client.run(TOKEN)