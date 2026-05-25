require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder
} = require("discord.js");

const fs = require("fs");

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const CONFIG_FILE = "./scrim_config.json";

const LOL_IMAGE =
  "https://cdn.discordapp.com/attachments/1496092605350547477/1506606864991911976/images_30.jpg?ex=6a0ee07c&is=6a0d8efc&hm=22d5028dd6d98c1a25ce314db7a8e1f5e380f5a635f9c5488c9fd4ef37b2647f&";

const VALO_IMAGE =
  "https://cdn.discordapp.com/attachments/1496092605350547477/1506606868775047168/images_29.jpg?ex=6a0ee07c&is=6a0d8efc&hm=cbb11d6696858d37baaf9df74630b77c16e79b50ab8f0509c8be648c9d94d26a&";

const POSITION_DIFF_THRESHOLD = 15;

const VALO_MAPS = [
  "ASCENT",
  "BIND",
  "HAVEN",
  "SPLIT",
  "LOTUS",
  "SUNSET",
  "ICEBOX",
  "ABYSS",
  "BREEZE",
  "FRACTURE",
  "PEARL"
];

const lobbies = {
  lol: {
    open: false,
    players: [],
    message: null,
    title: "LEAGUE OF LEGENDS",
    subtitle: "[ 소환사의 협곡 ]",
    image: LOL_IMAGE,
    color: 0x5865F2
  },
  valo: {
    open: false,
    players: [],
    message: null,
    title: "VALORANT",
    subtitle: "【 MAP NOT SELECTED 】",
    image: VALO_IMAGE,
    color: 0xFF4655
  }
};

function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    return { adminRoleId: null };
  }

  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  } catch {
    return { adminRoleId: null };
  }
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function randomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function isScrimAdmin(interaction) {
  const config = loadConfig();

  if (interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
    return true;
  }

  if (!config.adminRoleId) return false;

  return interaction.member.roles.cache.has(config.adminRoleId);
}

function isServerAdmin(interaction) {
  return interaction.member.permissions.has(PermissionFlagsBits.Administrator);
}

function tierName(game, tier) {
  if (game === "lol") {
    return {
      IRON: "아이언",
      BRONZE: "브론즈",
      SILVER: "실버",
      GOLD: "골드",
      PLATINUM: "플레",
      EMERALD: "에메",
      DIAMOND: "다이아",
      MASTER: "마스터",
      GRANDMASTER: "그마",
      CHALLENGER: "챌린저"
    }[tier] || tier;
  }

  return {
    IRON: "아이언",
    BRONZE: "브론즈",
    SILVER: "실버",
    GOLD: "골드",
    PLATINUM: "플래",
    DIAMOND: "다이아",
    ASCENDANT: "초월자",
    IMMORTAL: "불멸",
    RADIANT: "레디언트"
  }[tier] || tier;
}

function positionName(game, position) {
  if (game === "lol") {
    return {
      TOP: "탑",
      JUNGLE: "정글",
      MID: "미드",
      ADC: "원딜",
      SUPPORT: "서폿",
      ALL: "ALL"
    }[position] || position;
  }

  return {
    DUELIST1: "타격1선",
    DUELIST2: "타격2선",
    INITIATOR: "척후",
    SMOKE: "연막",
    SENTINEL: "감시",
    ALL: "ALL"
  }[position] || position;
}

function rankName(rank) {
  return {
    1: "I",
    2: "II",
    3: "III",
    4: "IV",
    0: ""
  }[rank] || "";
}

function tierText(game, tier, rank) {
  return `${tierName(game, tier)} ${rankName(rank)}`.trim();
}

function rawScore(game, tier, rank) {
  if (game === "lol") {
    const base = {
      IRON: 30,
      BRONZE: 50,
      SILVER: 75,
      GOLD: 90,
      PLATINUM: 100,
      EMERALD: 130,
      DIAMOND: 200,
      MASTER: 340,
      GRANDMASTER: 9999,
      CHALLENGER: 9999
    };

    if (tier === "GRANDMASTER" || tier === "CHALLENGER") return 9999;
    if (tier === "MASTER") return 340;

    if (tier === "DIAMOND") {
      const bonus = {
        1: 10,
        2: 5,
        3: -5,
        4: -10
      };

      return base[tier] + (bonus[rank] || 0);
    }

    return base[tier] || 0;
  }

  const base = {
    IRON: 40,
    BRONZE: 55,
    SILVER: 80,
    GOLD: 95,
    PLATINUM: 110,
    DIAMOND: 130,
    ASCENDANT: 170,
    IMMORTAL: 240,
    RADIANT: 320
  };

  if (tier === "RADIANT") return 320;

  const bonus = {
    1: -5,
    2: 0,
    3: 5,
    0: 0
  };

  return (base[tier] || 0) + (bonus[rank] || 0);
}

function getScore(game, currentTier, currentRank, peakTier, peakRank) {
  const currentScore = rawScore(game, currentTier, currentRank);
  const peakScore = rawScore(game, peakTier, peakRank);

  return Math.round(currentScore * 0.7 + peakScore * 0.3);
}

function validateRank(game, tier, rank) {
  if (game === "lol") {
    if (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier)) {
      if (rank !== 0) return "마스터 이상은 단계 `없음`을 선택해야 합니다.";
    }

    if (tier === "DIAMOND") {
      if (rank === 0) return "다이아는 I, II, III, IV 중 하나를 선택해야 합니다.";
    }

    return null;
  }

  if (tier === "RADIANT") {
    if (rank !== 0) return "레디언트는 단계 `없음`을 선택해야 합니다.";
  } else {
    if (rank === 0) return "레디언트가 아닌 티어는 I, II, III 중 하나를 선택해야 합니다.";
    if (rank === 4) return "발로란트는 IV 단계가 없습니다.";
  }

  return null;
}

function buildBannerEmbed(game) {
  const lobby = lobbies[game];

  return new EmbedBuilder()
    .setColor(lobby.color)
    .setImage(lobby.image);
}

function buildLobbyEmbed(game) {
  const lobby = lobbies[game];

  let description =
    `# **${lobby.title}**\n` +
    `## **${lobby.subtitle}**\n\n` +
    `**내전 참가자 (${lobby.players.length}/10)**\n`;

  for (let i = 0; i < 10; i++) {
    const player = lobby.players[i];

    if (player) {
      description +=
        `**${i + 1}. ${player.name}**\n` +
        `${tierText(game, player.currentTier, player.currentRank)} | ` +
        `최고 ${tierText(game, player.peakTier, player.peakRank)} | ` +
        `${positionName(game, player.position)}\n`;
    } else {
      description += `**${i + 1}.** -\n`;
    }
  }

  return new EmbedBuilder()
    .setColor(lobby.open ? lobby.color : 0x2B2D31)
    .setDescription(description)
    .addFields({
      name: "상태",
      value: lobby.open ? "모집 중" : "모집 종료",
      inline: true
    })
    .setFooter({
      text: "10명 모집 완료 시 자동으로 팀이 배정됩니다."
    })
    .setTimestamp();
}

function buildLobbyEmbeds(game) {
  return [buildBannerEmbed(game), buildLobbyEmbed(game)];
}

function buildValoMapRouletteEmbed(status, mapName) {
  return new EmbedBuilder()
    .setColor(0xFF4655)
    .setDescription(
      `VALORANT MAP ${status}\n\n` +
      `# **【 ${mapName} 】**`
    )
    .setTimestamp();
}

function teamScore(team) {
  return team.reduce((sum, player) => sum + player.score, 0);
}

function hasSamePosition(team, position) {
  if (position === "ALL") return false;
  return team.some(player => player.position === position);
}

function makeTeams(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score);

  const team1 = [];
  const team2 = [];

  for (const player of sorted) {
    const score1 = teamScore(team1);
    const score2 = teamScore(team2);

    const diffIfTeam1 = Math.abs((score1 + player.score) - score2);
    const diffIfTeam2 = Math.abs(score1 - (score2 + player.score));
    const scoreDiffGap = Math.abs(diffIfTeam1 - diffIfTeam2);

    if (scoreDiffGap <= POSITION_DIFF_THRESHOLD) {
      const posDup1 = hasSamePosition(team1, player.position);
      const posDup2 = hasSamePosition(team2, player.position);

      if (posDup1 && !posDup2) {
        team2.push(player);
      } else if (!posDup1 && posDup2) {
        team1.push(player);
      } else if (diffIfTeam1 <= diffIfTeam2) {
        team1.push(player);
      } else {
        team2.push(player);
      }
    } else {
      if (diffIfTeam1 <= diffIfTeam2) {
        team1.push(player);
      } else {
        team2.push(player);
      }
    }
  }

  return {
    team1,
    team2,
    score1: teamScore(team1),
    score2: teamScore(team2),
    diff: Math.abs(teamScore(team1) - teamScore(team2))
  };
}

function formatTeam(game, team) {
  let text = "";

  team.forEach((player, index) => {
    text +=
      `${index + 1}. ${player.name} | ` +
      `${tierText(game, player.currentTier, player.currentRank)} | ` +
      `최고 ${tierText(game, player.peakTier, player.peakRank)} | ` +
      `${positionName(game, player.position)}\n`;
  });

  return text || "-";
}

function buildTeamEmbed(game, result) {
  const lobby = lobbies[game];

  return new EmbedBuilder()
    .setColor(lobby.color)
    .setDescription(
      `# **${lobby.title}**\n` +
      `## **팀 배정 완료**`
    )
    .addFields(
      {
        name: "1팀",
        value: formatTeam(game, result.team1),
        inline: false
      },
      {
        name: "2팀",
        value: formatTeam(game, result.team2),
        inline: false
      }
    )
    .setFooter({
      text: "팀 배정은 내부 점수 우선, 점수 차이가 작을 때 포지션을 고려합니다."
    })
    .setTimestamp();
}

function addTierOptions(command, game) {
  if (game === "lol") {
    const tierChoices = [
      ["아이언", "IRON"],
      ["브론즈", "BRONZE"],
      ["실버", "SILVER"],
      ["골드", "GOLD"],
      ["플래티넘", "PLATINUM"],
      ["에메랄드", "EMERALD"],
      ["다이아", "DIAMOND"],
      ["마스터", "MASTER"],
      ["그마", "GRANDMASTER"],
      ["챌린저", "CHALLENGER"]
    ];

    const rankChoices = [
      ["I", 1],
      ["II", 2],
      ["III", 3],
      ["IV", 4],
      ["없음", 0]
    ];

    const positionChoices = [
      ["탑", "TOP"],
      ["정글", "JUNGLE"],
      ["미드", "MID"],
      ["원딜", "ADC"],
      ["서폿", "SUPPORT"],
      ["ALL", "ALL"]
    ];

    return command
      .addStringOption(option => {
        option.setName("현재티어").setDescription("현재 티어").setRequired(true);
        tierChoices.forEach(([name, value]) => option.addChoices({ name, value }));
        return option;
      })
      .addIntegerOption(option => {
        option.setName("현재단계").setDescription("현재 단계").setRequired(true);
        rankChoices.forEach(([name, value]) => option.addChoices({ name, value }));
        return option;
      })
      .addStringOption(option => {
        option.setName("최고티어").setDescription("최고 티어").setRequired(true);
        tierChoices.forEach(([name, value]) => option.addChoices({ name, value }));
        return option;
      })
      .addIntegerOption(option => {
        option.setName("최고단계").setDescription("최고 단계").setRequired(true);
        rankChoices.forEach(([name, value]) => option.addChoices({ name, value }));
        return option;
      })
      .addStringOption(option => {
        option.setName("포지션").setDescription("주 포지션").setRequired(true);
        positionChoices.forEach(([name, value]) => option.addChoices({ name, value }));
        return option;
      });
  }

  const tierChoices = [
    ["아이언", "IRON"],
    ["브론즈", "BRONZE"],
    ["실버", "SILVER"],
    ["골드", "GOLD"],
    ["플래티넘", "PLATINUM"],
    ["다이아몬드", "DIAMOND"],
    ["초월자", "ASCENDANT"],
    ["불멸", "IMMORTAL"],
    ["레디언트", "RADIANT"]
  ];

  const rankChoices = [
    ["I", 1],
    ["II", 2],
    ["III", 3],
    ["없음", 0]
  ];

  const positionChoices = [
    ["타격1선", "DUELIST1"],
    ["타격2선", "DUELIST2"],
    ["척후", "INITIATOR"],
    ["연막", "SMOKE"],
    ["감시", "SENTINEL"],
    ["ALL", "ALL"]
  ];

  return command
    .addStringOption(option => {
      option.setName("현재티어").setDescription("현재 티어").setRequired(true);
      tierChoices.forEach(([name, value]) => option.addChoices({ name, value }));
      return option;
    })
    .addIntegerOption(option => {
      option.setName("현재단계").setDescription("현재 단계").setRequired(true);
      rankChoices.forEach(([name, value]) => option.addChoices({ name, value }));
      return option;
    })
    .addStringOption(option => {
      option.setName("최고티어").setDescription("최고 티어").setRequired(true);
      tierChoices.forEach(([name, value]) => option.addChoices({ name, value }));
      return option;
    })
    .addIntegerOption(option => {
      option.setName("최고단계").setDescription("최고 단계").setRequired(true);
      rankChoices.forEach(([name, value]) => option.addChoices({ name, value }));
      return option;
    })
    .addStringOption(option => {
      option.setName("포지션").setDescription("주 포지션").setRequired(true);
      positionChoices.forEach(([name, value]) => option.addChoices({ name, value }));
      return option;
    });
}

function buildJoinCommand(name, description, game) {
  let command = new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .addStringOption(option =>
      option
        .setName("닉네임")
        .setDescription("표에 표시될 닉네임")
        .setRequired(true)
    );

  command = addTierOptions(command, game);
  return command;
}

async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName("내전관리자")
      .setDescription("내전 관리자 역할을 설정합니다.")
      .addRoleOption(option =>
        option
          .setName("역할")
          .setDescription("내전 관리자 역할")
          .setRequired(true)
      ),

    new SlashCommandBuilder()
      .setName("롤내전모집")
      .setDescription("롤 내전 모집을 시작합니다."),

    buildJoinCommand("롤내전참가", "롤 내전에 참가합니다.", "lol"),

    new SlashCommandBuilder()
      .setName("롤내전상태")
      .setDescription("롤 내전 모집 상태를 확인합니다."),

    new SlashCommandBuilder()
      .setName("롤내전취소")
      .setDescription("롤 내전 모집을 취소합니다."),

    new SlashCommandBuilder()
      .setName("발로내전모집")
      .setDescription("발로란트 내전 모집을 시작합니다."),

    buildJoinCommand("발로내전참가", "발로란트 내전에 참가합니다.", "valo"),

    new SlashCommandBuilder()
      .setName("발로내전상태")
      .setDescription("발로란트 내전 모집 상태를 확인합니다."),

    new SlashCommandBuilder()
      .setName("발로내전취소")
      .setDescription("발로란트 내전 모집을 취소합니다."),

    new SlashCommandBuilder()
      .setName("발로맵룰렛")
      .setDescription("발로란트 맵을 룰렛으로 추첨합니다.")
  ].map(command => command.toJSON());

  const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

  await rest.put(
    Routes.applicationCommands(process.env.CLIENT_ID),
    { body: commands }
  );

  console.log("슬래시 명령어 등록 완료");
}

async function setAdminRole(interaction) {
  if (!isServerAdmin(interaction)) {
    return interaction.reply({
      content: "서버 관리자만 내전 관리자 역할을 설정할 수 있습니다.",
      ephemeral: true
    });
  }

  const role = interaction.options.getRole("역할");
  const config = loadConfig();

  config.adminRoleId = role.id;
  saveConfig(config);

  return interaction.reply({
    content: `내전 관리자 역할이 '${role.name}' 역할로 설정되었습니다.`,
    ephemeral: true
  });
}

async function startLobby(interaction, game) {
  if (!isScrimAdmin(interaction)) {
    return interaction.reply({
      content: "내전 관리자만 사용할 수 있습니다.",
      ephemeral: true
    });
  }

  const lobby = lobbies[game];

  lobby.open = true;
  lobby.players = [];
  lobby.message = null;

  if (game === "valo") {
    lobby.subtitle = "【 MAP NOT SELECTED 】";
  }

  const msg = await interaction.reply({
    embeds: buildLobbyEmbeds(game),
    fetchReply: true
  });

  lobby.message = msg;
}

async function joinLobby(interaction, game) {
  const lobby = lobbies[game];

  if (!lobby.open) {
    return interaction.reply({
      content: "현재 모집 중이 아닙니다.",
      ephemeral: true
    });
  }

  if (lobby.players.find(player => player.discordId === interaction.user.id)) {
    return interaction.reply({
      content: "이미 참가했습니다.",
      ephemeral: true
    });
  }

  if (lobby.players.length >= 10) {
    return interaction.reply({
      content: "정원이 가득 찼습니다.",
      ephemeral: true
    });
  }

  const name = interaction.options.getString("닉네임");
  const currentTier = interaction.options.getString("현재티어");
  const currentRank = interaction.options.getInteger("현재단계");
  const peakTier = interaction.options.getString("최고티어");
  const peakRank = interaction.options.getInteger("최고단계");
  const position = interaction.options.getString("포지션");

  const currentError = validateRank(game, currentTier, currentRank);
  if (currentError) {
    return interaction.reply({
      content: `현재티어 오류: ${currentError}`,
      ephemeral: true
    });
  }

  const peakError = validateRank(game, peakTier, peakRank);
  if (peakError) {
    return interaction.reply({
      content: `최고티어 오류: ${peakError}`,
      ephemeral: true
    });
  }

  const score = getScore(game, currentTier, currentRank, peakTier, peakRank);

  lobby.players.push({
    discordId: interaction.user.id,
    discordTag: interaction.user.tag,
    name,
    currentTier,
    currentRank,
    peakTier,
    peakRank,
    position,
    score
  });

  if (lobby.message) {
    await lobby.message.edit({
      embeds: buildLobbyEmbeds(game)
    });
  }

  await interaction.reply({
    content: "참가 완료",
    ephemeral: true
  });

  if (lobby.players.length === 10) {
    lobby.open = false;

    if (lobby.message) {
      await lobby.message.edit({
        embeds: buildLobbyEmbeds(game)
      });
    }

    const result = makeTeams(lobby.players);

    await interaction.channel.send({
      embeds: [buildBannerEmbed(game), buildTeamEmbed(game, result)]
    });
for (const player of lobby.players) {
  const user = await client.users.fetch(player.discordId);

  await user.send(
    `내전 인원이 모두 모였습니다.\n` +
    `10분 내로 참석 부탁드립니다.`
  ).catch(() => null);
}
  }
}

async function showLobbyStatus(interaction, game) {
  return interaction.reply({
    embeds: buildLobbyEmbeds(game),
    ephemeral: true
  });
}

async function cancelLobby(interaction, game) {
  if (!isScrimAdmin(interaction)) {
    return interaction.reply({
      content: "내전 관리자만 사용할 수 있습니다.",
      ephemeral: true
    });
  }

  const lobby = lobbies[game];

  lobby.open = false;
  lobby.players = [];

  if (game === "valo") {
    lobby.subtitle = "【 MAP NOT SELECTED 】";
  }

  if (lobby.message) {
    await lobby.message.edit({
      embeds: buildLobbyEmbeds(game)
    }).catch(() => null);
  }

  lobby.message = null;

  return interaction.reply({
    content: "내전 모집이 취소되었습니다.",
    ephemeral: true
  });
}

async function runValoMapRoulette(interaction) {
  if (!isScrimAdmin(interaction)) {
    return interaction.reply({
      content: "내전 관리자만 사용할 수 있습니다.",
      ephemeral: true
    });
  }

  const lobby = lobbies.valo;

  if (!lobby.message) {
    return interaction.reply({
      content: "발로란트 내전 모집 메시지가 없습니다. 먼저 /발로내전모집 을 실행하세요.",
      ephemeral: true
    });
  }

  lobby.subtitle = "【 Rotation... 】";

  await lobby.message.edit({
    embeds: buildLobbyEmbeds("valo")
  }).catch(() => null);

  let currentMap = randomItem(VALO_MAPS);

  const rouletteMessage = await interaction.reply({
    embeds: [buildValoMapRouletteEmbed("ROTATION", currentMap)],
    fetchReply: true
  });

  const speeds = [
    25,
    30,
    35,
    40,
    45,
    55,
    70,
    90,
    130,
    190,
    280,
    400,
    600,
    850
  ];

  for (const speed of speeds) {
    currentMap = randomItem(VALO_MAPS);

    await rouletteMessage.edit({
      embeds: [buildValoMapRouletteEmbed("ROTATION", currentMap)]
    }).catch(() => null);

    await wait(speed);
  }

  const finalMap = randomItem(VALO_MAPS);

  await rouletteMessage.edit({
    embeds: [buildValoMapRouletteEmbed("SELECTED", finalMap)]
  }).catch(() => null);

  await wait(500);

  await rouletteMessage.edit({
    embeds: [buildValoMapRouletteEmbed("SELECTED", `✦ ${finalMap} ✦`)]
  }).catch(() => null);

  await wait(5500);

  await rouletteMessage.delete().catch(() => null);

  lobby.subtitle = `【 ${finalMap} 】`;

  await lobby.message.edit({
    embeds: buildLobbyEmbeds("valo")
  }).catch(() => null);
}

client.once("ready", async () => {
  console.log(`로그인됨: ${client.user.tag}`);

  try {
    await registerCommands();
  } catch (err) {
    console.error("명령어 등록 실패:", err);
  }
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const name = interaction.commandName;

  if (name === "내전관리자") return setAdminRole(interaction);

  if (name === "롤내전모집") return startLobby(interaction, "lol");
  if (name === "롤내전참가") return joinLobby(interaction, "lol");
  if (name === "롤내전상태") return showLobbyStatus(interaction, "lol");
  if (name === "롤내전취소") return cancelLobby(interaction, "lol");

  if (name === "발로내전모집") return startLobby(interaction, "valo");
  if (name === "발로내전참가") return joinLobby(interaction, "valo");
  if (name === "발로내전상태") return showLobbyStatus(interaction, "valo");
  if (name === "발로내전취소") return cancelLobby(interaction, "valo");
  if (name === "발로맵룰렛") return runValoMapRoulette(interaction);
});

client.login(process.env.DISCORD_TOKEN);
