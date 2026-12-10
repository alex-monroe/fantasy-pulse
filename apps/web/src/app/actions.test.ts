import { invalidateTeamsSnapshots } from '@/lib/teams-cache';
import { loadStoredSleeperPlayers } from '@/lib/sleeper-players/pool';
import logger from "@/utils/logger";
import * as actions from './actions';
const {
  getTeams,
  buildSleeperTeams,
  buildYahooTeams,
  getSleeperPlayersResources,
  invalidateSleeperPlayersCache,
} = actions;
import { mapSleeperPlayer } from '@roster-loom/core';
import { SleeperRoster, SleeperMatchup, SleeperUser, SleeperPlayer } from '@roster-loom/core';
import { createClient } from '@/utils/supabase/server';
import {
  getCurrentSleeperLeagues,
  getLeagueScoringSettings,
  getWeeklyProjections,
  getNflState,
} from '@/app/integrations/sleeper/actions';
import {
  getYahooUserTeams,
  getYahooRoster,
  getYahooMatchups,
  getYahooPlayerScores,
  getYahooAccessToken,
} from '@/app/integrations/yahoo/actions';
import {
  getLeagues as getOttoneuLeagues,
  getOttoneuTeamInfo,
} from '@/app/integrations/ottoneu/actions';
import {
  getLeagues as getEspnLeagues,
  getTeams as getEspnTeamRows,
  getEspnMatchup,
} from '@/app/integrations/espn/actions';

jest.mock('@/utils/logger', () => {
  const logger: Record<string, any> = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
  logger.child = jest.fn(() => logger);
  return { __esModule: true, default: logger };
});
jest.mock('@/utils/supabase/server', () => ({
  createClient: jest.fn(),
}));

jest.mock('@/app/integrations/sleeper/actions', () => ({
  getCurrentSleeperLeagues: jest.fn(),
  getLeagueScoringSettings: jest.fn(),
  getWeeklyProjections: jest.fn(),
  getNflState: jest.fn(),
}));

jest.mock('@/app/integrations/yahoo/actions', () => ({
  getYahooUserTeams: jest.fn(),
  getYahooRoster: jest.fn(),
  getYahooMatchups: jest.fn(),
  getYahooPlayerScores: jest.fn(),
  getYahooAccessToken: jest.fn(),
}));

jest.mock('@/app/integrations/ottoneu/actions', () => ({
  getLeagues: jest.fn(),
  getOttoneuTeamInfo: jest.fn(),
}));

jest.mock('@/app/integrations/espn/actions', () => ({
  getLeagues: jest.fn(),
  getTeams: jest.fn(),
  getEspnMatchup: jest.fn(),
}));


global.fetch = jest.fn();

jest.mock('@/lib/sleeper-players/pool', () => ({
  SLEEPER_PLAYERS_URL: 'https://api.sleeper.app/v1/players/nfl',
  loadStoredSleeperPlayers: jest.fn(),
}));

describe('actions', () => {
  const mockSupabase = {
    auth: {
      getUser: jest.fn(),
    },
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn(),
  };

  const mockScoreboard = {
    events: [
      {
        date: '2025-09-21T17:00:00Z',
        status: {
          type: { state: 'pre', shortDetail: 'Sun 1:00 PM' },
          displayClock: '0:00',
          period: 0,
        },
        competitions: [
          {
            startDate: '2025-09-21T17:00:00Z',
            status: {
              type: { state: 'pre', shortDetail: 'Sun 1:00 PM' },
              displayClock: '0:00',
              period: 0,
            },
            competitors: [
              { team: { abbreviation: 'TEAMA' } },
              { team: { abbreviation: 'TEAMB' } },
            ],
          },
        ],
      },
      {
        date: '2025-09-21T17:25:00Z',
        status: {
          type: { state: 'in', shortDetail: 'Q2 05:10' },
          displayClock: '5:10',
          period: 2,
        },
        competitions: [
          {
            startDate: '2025-09-21T17:25:00Z',
            status: {
              type: { state: 'in', shortDetail: 'Q2 05:10' },
              displayClock: '5:10',
              period: 2,
            },
            competitors: [
              { team: { abbreviation: 'TEAMC' } },
              { team: { abbreviation: 'TEAMD' } },
            ],
          },
        ],
      },
    ],
  };

  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(async () => {
    jest.clearAllMocks();
    invalidateTeamsSnapshots();
    (loadStoredSleeperPlayers as jest.Mock).mockReset().mockResolvedValue(null);
    (fetch as jest.Mock).mockReset();

    (createClient as jest.Mock).mockReturnValue(mockSupabase);
    (getCurrentSleeperLeagues as jest.Mock).mockClear();
    (getLeagueScoringSettings as jest.Mock).mockReset().mockResolvedValue({ scoringSettings: {} });
    (getWeeklyProjections as jest.Mock).mockReset().mockResolvedValue({ projections: [] });
    (getNflState as jest.Mock)
      .mockReset()
      .mockResolvedValue({ state: { week: 1, season: '2025', season_type: 'regular' } });
    (getYahooUserTeams as jest.Mock).mockClear();
    (getYahooRoster as jest.Mock).mockClear();
    (getYahooMatchups as jest.Mock).mockClear();
    (getYahooPlayerScores as jest.Mock).mockClear();
    (getYahooAccessToken as jest.Mock).mockClear();
    (getYahooUserTeams as jest.Mock).mockResolvedValue({
      teams: [],
      error: null,
      accessToken: 'token',
    });
    (getOttoneuLeagues as jest.Mock).mockClear();
    (getOttoneuTeamInfo as jest.Mock).mockClear();
    (getYahooAccessToken as jest.Mock).mockResolvedValue({ access_token: 'token' });
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await invalidateSleeperPlayersCache();
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe('mapSleeperPlayer', () => {
    const matchup: SleeperMatchup = {
      roster_id: 1,
      matchup_id: 1,
      points: 0,
      players: ['1'],
      players_points: { '1': 12 },
    };

    const roster: SleeperRoster = {
      owner_id: 'sleeper-user-1',
      roster_id: 1,
      players: ['1'],
      starters: ['1'],
    };

    const playersData: Record<string, SleeperPlayer> = {
      '1': { full_name: 'Player One', position: 'QB', team: 'TEAMA' },
    };

    it('maps player data when Sleeper information exists', () => {
      const result = mapSleeperPlayer({
        playerId: '1',
        playersData,
        matchup,
        roster,
      });

      expect(result).toEqual({
        id: '1',
        name: 'Player One',
        position: 'QB',
        realTeam: 'TEAMA',
        score: 12,
        gameStatus: 'pregame',
        gameStartTime: null,
        gameQuarter: null,
        gameClock: null,
        onUserTeams: 0,
        onOpponentTeams: 0,
        gameDetails: { score: '', timeRemaining: '', fieldPosition: '' },
        imageUrl: 'https://sleepercdn.com/content/nfl/players/thumb/1.jpg',
        onBench: false,
      });
    });

    it('returns null when player data is not available', () => {
      const result = mapSleeperPlayer({
        playerId: 'unknown',
        playersData,
        matchup,
        roster,
      });

      expect(result).toBeNull();
    });

    it('scores the projection against the league scoring settings, not pts_half_ppr', () => {
      const result = mapSleeperPlayer({
        playerId: '1',
        playersData,
        matchup,
        roster,
        projection: {
          player_id: '1',
          week: 1,
          season: '2025',
          stats: { pass_yd: 250, pass_td: 2, pts_half_ppr: 999 },
        },
        scoringSettings: { pass_yd: 0.04, pass_td: 4 },
      });

      expect(result?.projectedPoints).toBe(250 * 0.04 + 2 * 4);
    });

    it('omits projectedPoints when there is no projection for the player', () => {
      const result = mapSleeperPlayer({
        playerId: '1',
        playersData,
        matchup,
        roster,
        scoringSettings: { pass_yd: 0.04 },
      });

      expect(result?.projectedPoints).toBeUndefined();
    });
  });

  describe('getSleeperPlayersResources', () => {
    const mockPlayersFetch = (players: Record<string, unknown>) => {
      (fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve(players),
      });
    };

    it('uses the stored pool without fetching Sleeper when one is available', async () => {
      (loadStoredSleeperPlayers as jest.Mock).mockResolvedValue({
        players: { '1': { full_name: 'Stored Player', position: 'WR', team: 'SEA', active: true } },
        fetchedAt: '2026-09-19T09:00:00Z',
      });

      const { playersData, playerNameMap } = await getSleeperPlayersResources({
        forceRefresh: true,
      });

      expect(fetch).not.toHaveBeenCalled();
      expect(playersData['1'].full_name).toBe('Stored Player');
      expect(playerNameMap['stored player']).toBe('1');
    });

    it('falls back to fetching Sleeper when no usable stored pool exists', async () => {
      mockPlayersFetch({ '2': { full_name: 'Live Player', position: 'RB', team: 'DAL', active: true } });

      const { playerNameMap } = await getSleeperPlayersResources({ forceRefresh: true });

      expect(loadStoredSleeperPlayers).toHaveBeenCalled();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(playerNameMap['live player']).toBe('2');
    });

    // Sleeper keys its pool by numeric player id, and JS iterates those keys
    // in ascending numeric order, so each collision below lists the wrong
    // player under the higher id: he is seen last and would win a
    // last-write-wins map.
    it('keeps the rostered player when a retired namesake is seen later', async () => {
      mockPlayersFetch({
        '6794': {
          full_name: 'Justin Jefferson',
          first_name: 'Justin',
          last_name: 'Jefferson',
          position: 'WR',
          team: 'MIN',
          active: true,
          search_rank: 4,
        },
        '9999999': {
          full_name: 'Justin Jefferson',
          first_name: 'Justin',
          last_name: 'Jefferson',
          position: 'LB',
          team: null,
          active: false,
          search_rank: 9999999,
        },
      });

      const { playerNameMap } = await getSleeperPlayersResources({
        forceRefresh: true,
      });

      expect(playerNameMap['justin jefferson']).toBe('6794');
    });

    it('prefers the fantasy-rosterable player over an active defender', async () => {
      mockPlayersFetch({
        '10': {
          full_name: 'Sample Name',
          position: 'WR',
          team: 'MIN',
          active: true,
        },
        '20': {
          full_name: 'Sample Name',
          position: 'LB',
          team: 'SEA',
          active: true,
        },
      });

      const { playerNameMap } = await getSleeperPlayersResources({
        forceRefresh: true,
      });

      expect(playerNameMap['sample name']).toBe('10');
    });

    it('breaks ties between equally plausible players on search rank', async () => {
      mockPlayersFetch({
        '30': {
          full_name: 'Mike Williams',
          position: 'WR',
          team: 'PIT',
          active: true,
          search_rank: 60,
        },
        '40': {
          full_name: 'Mike Williams',
          position: 'WR',
          team: 'NYJ',
          active: true,
          search_rank: 600,
        },
      });

      const { playerNameMap } = await getSleeperPlayersResources({
        forceRefresh: true,
      });

      expect(playerNameMap['mike williams']).toBe('30');
    });

    it('still maps players whose records omit activity metadata', async () => {
      mockPlayersFetch({
        '1': { full_name: 'Player One', position: 'QB', team: 'TEAMA' },
      });

      const { playerNameMap } = await getSleeperPlayersResources({
        forceRefresh: true,
      });

      expect(playerNameMap['player one']).toBe('1');
    });
  });

  describe('buildSleeperTeams', () => {
    const mockPlayersData: Record<string, SleeperPlayer> = {
      '1': { full_name: 'Player One', position: 'QB', team: 'TEAMA' },
      '2': { full_name: 'Player Two', position: 'WR', team: 'TEAMB' },
    };
    const mockRosters: SleeperRoster[] = [
      { owner_id: 'sleeper-user-1', roster_id: 1, players: ['1'], starters: ['1'] },
      { owner_id: 'sleeper-user-2', roster_id: 2, players: ['2'], starters: ['2'] },
    ];
    const mockMatchups: SleeperMatchup[] = [
      {
        roster_id: 1,
        matchup_id: 1,
        points: 100,
        players_points: { '1': 20 },
        players: ['1'],
      },
      {
        roster_id: 2,
        matchup_id: 1,
        points: 90,
        players_points: { '2': 15 },
        players: ['2'],
      },
    ];
    const mockLeagueUsers: SleeperUser[] = [
      { user_id: 'sleeper-user-1', display_name: 'User A', metadata: { team_name: 'Team A' } },
      { user_id: 'sleeper-user-2', display_name: 'User B', metadata: { team_name: 'Team B' } },
    ];

    it('returns empty array when getLeagues fails', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({ leagues: null, error: 'err' });
      const result = await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} }
      );
      expect(result).toEqual([]);
    });

    it('builds sleeper teams correctly', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ id: 1, league_id: 'sleeper-league-1' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockRosters) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      const result = await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} }
      );

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Team A');
      // Leagues must be resolved live by Sleeper user id so a new season's
      // league_id is picked up, not read from the stale connect-time copy.
      expect(getCurrentSleeperLeagues).toHaveBeenCalledWith('sleeper-user-1');
    });

    it('dedupes leagues that Sleeper lists more than once', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [
          { id: 1, league_id: 'sleeper-league-1' },
          { id: 1, league_id: 'sleeper-league-1' },
        ],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockRosters) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      const result = await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} }
      );

      expect(result).toHaveLength(1);
    });

    it('skips leagues when sleeper data is incomplete', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ id: 1, league_id: 'sleeper-league-1' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(null) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      const result = await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} }
      );

      expect(result).toEqual([]);
    });

    it('logs one warning naming each league that did not produce a team', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [
          { id: 1, league_id: 'league-ok', name: 'Works' },
          { id: 2, league_id: 'league-co-owned', name: 'Co-owned' },
        ],
        error: null,
      });

      const coOwnedRosters = [
        { owner_id: 'someone-else', roster_id: 1, players: [], starters: [] },
      ];
      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockRosters) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(coOwnedRosters) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      const result = await buildSleeperTeams(
        { id: 1, user_id: 'app-user', provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} }
      );

      expect(result).toHaveLength(1);
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'app-user',
          provider: 'sleeper',
          leaguesListed: 2,
          teamsBuilt: 1,
          skipped: [
            expect.objectContaining({
              leagueId: 'league-co-owned',
              leagueName: 'Co-owned',
              reason: expect.stringContaining('no roster'),
            }),
          ],
        }),
        'Sleeper: some leagues did not produce a team'
      );
    });

    it('does not warn when every league produces a team', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ id: 1, league_id: 'sleeper-league-1' }],
        error: null,
      });
      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockRosters) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} }
      );

      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('omits players without Sleeper player data', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ id: 1, league_id: 'sleeper-league-1' }],
        error: null,
      });

      const playersDataWithMissing: Record<string, SleeperPlayer> = {
        '1': { full_name: 'Player One', position: 'QB', team: 'TEAMA' },
      };

      const rostersWithUnknown: SleeperRoster[] = [
        { owner_id: 'sleeper-user-1', roster_id: 1, players: ['1'], starters: ['1'] },
        { owner_id: 'sleeper-user-2', roster_id: 2, players: ['3'], starters: ['3'] },
      ];

      const matchupsWithUnknown: SleeperMatchup[] = [
        {
          roster_id: 1,
          matchup_id: 1,
          points: 100,
          players_points: { '1': 20 },
          players: ['1'],
        },
        {
          roster_id: 2,
          matchup_id: 1,
          points: 90,
          players_points: { '3': 15 },
          players: ['3'],
        },
      ];

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(rostersWithUnknown) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(matchupsWithUnknown) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      const result = await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: playersDataWithMissing, playerNameMap: {} }
      );

      expect(result).toHaveLength(1);
      expect(result[0].players).toHaveLength(1);
      expect(result[0].players[0].id).toBe('1');
      expect(result[0].opponent.players).toEqual([]);
    });

    it('attaches projected points scored against the league scoring settings', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ id: 1, league_id: 'sleeper-league-1', season: '2025' }],
        error: null,
      });
      (getLeagueScoringSettings as jest.Mock).mockResolvedValue({
        scoringSettings: { rec: 0.5, rec_yd: 0.1 },
      });
      (getWeeklyProjections as jest.Mock).mockResolvedValue({
        projections: [
          { player_id: '1', week: 1, season: '2025', stats: { rec: 4, rec_yd: 60 } },
        ],
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockRosters) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      const result = await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} }
      );

      expect(getWeeklyProjections).toHaveBeenCalledWith('2025', 1);
      expect(result[0].players[0].projectedPoints).toBe(4 * 0.5 + 60 * 0.1);
      // No projection row for player 2 -> no projectedPoints field.
      expect(result[0].opponent.players[0].projectedPoints).toBeUndefined();
    });

    it('reuses request-wide projections for a same-season league instead of refetching', async () => {
      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ id: 1, league_id: 'sleeper-league-1', season: '2025' }],
        error: null,
      });
      (getLeagueScoringSettings as jest.Mock).mockResolvedValue({
        scoringSettings: { rec: 0.5, rec_yd: 0.1 },
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockRosters) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) });

      const result = await buildSleeperTeams(
        { id: 1, provider_user_id: 'sleeper-user-1' },
        1,
        { playersData: mockPlayersData, playerNameMap: {} },
        {
          season: '2025',
          byPlayerId: new Map([
            ['1', { player_id: '1', week: 1, season: '2025', stats: { rec: 4, rec_yd: 60 } } as any],
          ]),
        }
      );

      expect(getWeeklyProjections).not.toHaveBeenCalled();
      expect(result[0].players[0].projectedPoints).toBe(4 * 0.5 + 60 * 0.1);
    });
  });

  describe('buildYahooTeams', () => {
    const playerNameMap = { 'player one': '1' };

    beforeEach(() => {
      (getYahooAccessToken as jest.Mock).mockResolvedValue({ access_token: 'token' });
    });

    it('returns empty array when getYahooUserTeams fails', async () => {
      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: null,
        error: 'err',
        accessToken: null,
      });
      const result = await buildYahooTeams({ id: 'int-2' }, playerNameMap, 1);
      expect(result).toEqual([]);
      expect(getYahooAccessToken).not.toHaveBeenCalled();
    });

    it('builds yahoo teams correctly', async () => {
      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: {
            team_id: 'user-team-id',
            name: 'Yahoo User Team',
            totalPoints: '120',
            team_key: 'user-team-key',
          },
          opponentTeam: {
            team_id: 'opp-team-id',
            name: 'Yahoo Opponent Team',
            totalPoints: '110',
            team_key: 'opp-team-key',
          },
        },
        error: null,
      });

      (getYahooRoster as jest.Mock)
        .mockResolvedValueOnce({
          players: [
            {
              player_key: 'p1',
              name: 'Player One',
              display_position: 'QB',
              editorial_team_abbr: 'TEAMC',
              onBench: false,
              headshot: 'img1',
            },
          ],
          error: null,
        })
        .mockResolvedValueOnce({
          players: [
            {
              player_key: 'p2',
              name: 'Player Two',
              display_position: 'WR',
              editorial_team_abbr: 'TEAMD',
              onBench: false,
              headshot: 'img2',
            },
          ],
          error: null,
        });

      (getYahooPlayerScores as jest.Mock)
        .mockResolvedValueOnce({
          players: [{ player_key: 'p1', totalPoints: 25 }],
          error: null,
        })
        .mockResolvedValueOnce({
          players: [{ player_key: 'p2', totalPoints: 15 }],
          error: null,
        });

      const result = await buildYahooTeams({ id: 'int-2' }, playerNameMap, 1);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Yahoo User Team');
      expect(result[0].players[0].imageUrl).toBe(
        'https://sleepercdn.com/content/nfl/players/thumb/1.jpg'
      );
      expect(result[0].opponent.players[0].imageUrl).toBe(
        'https://sleepercdn.com/images/v2/icons/player_default.webp'
      );
      expect(getYahooAccessToken).not.toHaveBeenCalled();
      expect(getYahooMatchups).toHaveBeenCalledWith(
        'int-2',
        'yahoo-team-1',
        'token',
        1
      );
      expect(getYahooRoster).toHaveBeenCalledWith(
        'int-2',
        'yahoo-league-1',
        'user-team-id',
        'token'
      );
      expect(getYahooPlayerScores).toHaveBeenCalledWith(
        'int-2',
        'yahoo-team-1',
        'token',
        1
      );
    });

    it('attaches a Sleeper-projection-derived projectedPoints, name-matched to the roster', async () => {
      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });
      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: { team_id: 'user-team-id', name: 'Yahoo User Team', totalPoints: '120', team_key: 'user-team-key' },
          opponentTeam: { team_id: 'opp-team-id', name: 'Yahoo Opponent Team', totalPoints: '110', team_key: 'opp-team-key' },
        },
        error: null,
      });
      (getYahooRoster as jest.Mock)
        .mockResolvedValueOnce({
          players: [
            { player_key: 'p1', name: 'Player One', display_position: 'QB', editorial_team_abbr: 'TEAMC', onBench: false },
          ],
          error: null,
        })
        .mockResolvedValueOnce({ players: [], error: null });
      (getYahooPlayerScores as jest.Mock)
        .mockResolvedValueOnce({ players: [{ player_key: 'p1', totalPoints: 25 }], error: null })
        .mockResolvedValueOnce({ players: [], error: null });

      const sleeperProjectionsByPlayerId = new Map([
        ['1', { player_id: '1', week: 1, season: '2025', stats: { pts_half_ppr: 18.4, pts_ppr: 20.1 } }],
      ]);

      const result = await buildYahooTeams(
        { id: 'int-2' },
        playerNameMap,
        1,
        undefined,
        undefined,
        undefined,
        sleeperProjectionsByPlayerId
      );

      expect(result[0].players[0].projectedPoints).toBe(18.4);
    });

    it('skips team when user roster fetch fails while still requesting opponent roster', async () => {
      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: {
            team_id: 'user-team-id',
            name: 'Yahoo User Team',
            totalPoints: '120',
            team_key: 'user-team-key',
          },
          opponentTeam: {
            team_id: 'opp-team-id',
            name: 'Yahoo Opponent Team',
            totalPoints: '110',
            team_key: 'opp-team-key',
          },
        },
        error: null,
      });

      (getYahooRoster as jest.Mock)
        .mockResolvedValueOnce({ players: null, error: 'User roster error' })
        .mockResolvedValueOnce({
          players: [
            {
              player_key: 'p2',
              name: 'Player Two',
              display_position: 'WR',
              editorial_team_abbr: 'TEAMD',
              onBench: false,
              headshot: 'img2',
            },
          ],
          error: null,
        });

      const result = await buildYahooTeams({ id: 'int-2' }, playerNameMap, 1);

      expect(result).toEqual([]);
      expect(getYahooRoster).toHaveBeenCalledTimes(2);
      // User player scores are prefetched alongside matchups (PR #177), so
      // the call has already fired by the time we discover the roster error.
      // We never request opponent scores, so only the prefetch should show up.
      expect(getYahooPlayerScores).toHaveBeenCalledTimes(1);
      expect(getYahooPlayerScores).toHaveBeenCalledWith(
        'int-2',
        'yahoo-team-1',
        'token',
        1
      );
    });

    it('logs and continues when player score fetch rejects', async () => {
      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: {
            team_id: 'user-team-id',
            name: 'Yahoo User Team',
            totalPoints: '120',
            team_key: 'user-team-key',
          },
          opponentTeam: {
            team_id: 'opp-team-id',
            name: 'Yahoo Opponent Team',
            totalPoints: '110',
            team_key: 'opp-team-key',
          },
        },
        error: null,
      });

      (getYahooRoster as jest.Mock)
        .mockResolvedValueOnce({
          players: [
            {
              player_key: 'p1',
              name: 'Player One',
              display_position: 'QB',
              editorial_team_abbr: 'TEAMC',
              onBench: false,
              headshot: 'img1',
            },
          ],
          error: null,
        })
        .mockResolvedValueOnce({
          players: [
            {
              player_key: 'p2',
              name: 'Player Two',
              display_position: 'WR',
              editorial_team_abbr: 'TEAMD',
              onBench: false,
              headshot: 'img2',
            },
          ],
          error: null,
        });

      (getYahooPlayerScores as jest.Mock)
        .mockRejectedValueOnce(new Error('network error'))
        .mockResolvedValueOnce({
          players: [{ player_key: 'p2', totalPoints: 15 }],
          error: null,
        });

      const result = await buildYahooTeams({ id: 'int-2' }, playerNameMap, 1);

      expect(result).toHaveLength(1);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'yahoo',
          teamKey: 'user-team-key',
          err: expect.any(Error),
        }),
        'Yahoo: could not fetch user player scores'
      );
    });
  });

  describe('getTeams', () => {
    const mockPlayersData = {
      '1': { full_name: 'Player One', position: 'QB', team: 'TEAMA' },
      '2': { full_name: 'Player Two', position: 'WR', team: 'TEAMB' },
      'player one': { full_name: 'Player One', position: 'QB', team: 'TEAMA' },
    };

    const mockRosters = [
      { owner_id: 'sleeper-user-1', roster_id: 1, players: ['1'], starters: ['1'] },
      { owner_id: 'sleeper-user-2', roster_id: 2, players: ['2'], starters: ['2'] },
    ];

    const mockMatchups = [
      {
        roster_id: 1,
        matchup_id: 1,
        points: 100,
        players_points: { '1': 20 },
        players: ['1'],
      },
      {
        roster_id: 2,
        matchup_id: 1,
        points: 90,
        players_points: { '2': 15 },
        players: ['2'],
      },
    ];

    const mockLeagueUsers = [
      { user_id: 'sleeper-user-1', display_name: 'User A', metadata: { team_name: 'Team A' } },
      { user_id: 'sleeper-user-2', display_name: 'User B', metadata: { team_name: 'Team B' } },
    ];

    it('should return an error if user is not logged in', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
      const result = await getTeams();
      expect(result).toEqual({ error: 'You must be logged in.' });
    });

    it('should return an error if fetching integrations fails', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({ error: { message: 'Integrations fetch error' } });
      const result = await getTeams();
      expect(result).toEqual({ error: 'Integrations fetch error' });
    });

    it('should fetch and process sleeper teams correctly', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-1', provider: 'sleeper', provider_user_id: 'sleeper-user-1' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) }) // nflStateResponse
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) }) // playersResponse
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) }) // scoreboardResponse
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockRosters) }) // rostersResponse
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockMatchups) }) // matchupsResponse
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockLeagueUsers) }); // leagueUsersResponse

      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ id: 'league-1', league_id: 'sleeper-league-1' }],
        error: null,
      });

      const result = await getTeams();

      expect(result.teams).toBeDefined();
      const sleeperTeams = result.teams!;
      expect(sleeperTeams.length).toBe(1);
      expect(sleeperTeams[0].name).toBe('Team A');
      expect(sleeperTeams[0].players[0].gameStatus).toBe('pregame');
      expect(sleeperTeams[0].players[0].gameStartTime).toBe('2025-09-21T17:00:00Z');
    });

    it('should fetch and process yahoo teams correctly', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-2', provider: 'yahoo' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) }) // nflStateResponse
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) }) // playersResponse
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) }); // scoreboardResponse

      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: { team_id: 'user-team-id', name: 'Yahoo User Team', totalPoints: '120' },
          opponentTeam: { team_id: 'opp-team-id', name: 'Yahoo Opponent Team', totalPoints: '110' },
        },
        error: null,
      });

      (getYahooRoster as jest.Mock)
        .mockResolvedValue({
          players: [{ player_key: 'p1', name: 'Player One', display_position: 'QB', editorial_team_abbr: 'TEAMC', onBench: false }],
          error: null,
        });


      (getYahooPlayerScores as jest.Mock)
        .mockResolvedValue({
          players: [{ player_key: 'p1', totalPoints: 25 }],
          error: null,
        });

      const result = await getTeams();

      expect(result.teams).toBeDefined();
      const yahooTeams = result.teams!;
      expect(yahooTeams.length).toBe(1);
      expect(yahooTeams[0].name).toBe('Yahoo User Team');
      expect(yahooTeams[0].totalScore).toBe(120);
      expect(yahooTeams[0].players[0].gameStatus).toBe('in_progress');
      expect(yahooTeams[0].players[0].gameQuarter).toBe('Q2');
      expect(yahooTeams[0].players[0].gameClock).toBe('5:10');
    });

    it('reads Yahoo tokens/teams with the caller-supplied client and user id (mobile bearer-token requests carry no cookies)', async () => {
      // Mirrors /api/teams/refresh: the mobile app authenticates via
      // `Authorization: Bearer <jwt>` and getTeams() is called with an
      // explicit client + userId instead of relying on the cookie-based
      // default. getYahooUserTeams/buildYahooTeams must be called with
      // that same client and the integration's user id, not fall back to
      // a fresh cookie-based client and `supabase.auth.getUser()` (which
      // can't resolve a session for a bearer-only client) - or the Yahoo
      // team silently disappears on mobile the same way Ottoneu did.
      const bearerClient: any = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({
          data: [{ id: 'int-2', provider: 'yahoo', user_id: 'user-1' }],
          error: null,
        }),
      };

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) });

      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [],
        error: null,
        accessToken: 'token',
      });

      await getTeams(bearerClient, 'user-1');

      expect(getYahooUserTeams).toHaveBeenCalledWith('int-2', bearerClient, 'user-1');
      // The cookie-based default client must never be created for this call.
      expect(createClient).not.toHaveBeenCalled();
    });

    it('should continue if getLeagues returns an error', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-1', provider: 'sleeper', provider_user_id: 'sleeper-user-1' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) });

      (getCurrentSleeperLeagues as jest.Mock).mockResolvedValue({
        leagues: null,
        error: 'Failed to fetch leagues',
      });

      const result = await getTeams();
      expect(result.teams).toEqual([]);
    });

    it('should continue if getYahooUserTeams returns an error', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-2', provider: 'yahoo' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) });

      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: null,
        error: 'Failed to fetch yahoo teams',
        accessToken: null,
      });

      const result = await getTeams();
      expect(result.teams).toEqual([]);
    });

    it('should continue if getYahooMatchups returns an error', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-2', provider: 'yahoo' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) });

      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: null,
        error: 'Failed to fetch yahoo matchups',
      });

      const result = await getTeams();
      expect(result.teams).toEqual([]);
    });

    it('should log an error if getYahooPlayerScores for user fails', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-2', provider: 'yahoo' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) });

      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: { team_id: 'user-team-id', name: 'Yahoo User Team', totalPoints: '120', team_key: 'user-team-key' },
          opponentTeam: { team_id: 'opp-team-id', name: 'Yahoo Opponent Team', totalPoints: '110', team_key: 'opp-team-key' },
        },
        error: null,
      });

      (getYahooRoster as jest.Mock).mockResolvedValue({
        players: [{ player_key: 'p1', name: 'Player One', display_position: 'QB', editorial_team_abbr: 'TEAMC', onBench: false }],
        error: null,
      });

      (getYahooPlayerScores as jest.Mock)
        .mockResolvedValueOnce({
          players: null,
          error: 'User scores fetch error',
        })
        .mockResolvedValueOnce({
          players: [{ player_key: 'p1', totalPoints: 25 }],
          error: null,
        });

      await getTeams();
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'yahoo',
          teamKey: 'user-team-key',
          error: 'User scores fetch error',
        }),
        'Yahoo: could not fetch user player scores'
      );
    });

    it('should log an error if getYahooPlayerScores for opponent fails', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-2', provider: 'yahoo' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(mockPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) });

      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: { team_id: 'user-team-id', name: 'Yahoo User Team', totalPoints: '120', team_key: 'user-team-key' },
          opponentTeam: { team_id: 'opp-team-id', name: 'Yahoo Opponent Team', totalPoints: '110', team_key: 'opp-team-key' },
        },
        error: null,
      });

      (getYahooRoster as jest.Mock).mockResolvedValue({
        players: [{ player_key: 'p1', name: 'Player One', display_position: 'QB', editorial_team_abbr: 'TEAMC', onBench: false }],
        error: null,
      });

      (getYahooPlayerScores as jest.Mock)
        .mockResolvedValueOnce({
          players: [{ player_key: 'p1', totalPoints: 25 }],
          error: null,
        })
        .mockResolvedValueOnce({
          players: null,
          error: 'Opponent scores fetch error',
        });

      await getTeams();
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'yahoo',
          teamKey: 'opp-team-key',
          error: 'Opponent scores fetch error',
        }),
        'Yahoo: could not fetch opponent player scores'
      );
    });

    it('should map yahoo players to sleeper players with fuzzy name matching', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 'int-2', provider: 'yahoo' }],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({
          json: () =>
            Promise.resolve({
              '1': { full_name: 'Player One', position: 'QB', team: 'TEAMA' },
            }),
        })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) });

      (getYahooUserTeams as jest.Mock).mockResolvedValue({
        teams: [{ id: 'team-1', team_key: 'yahoo-team-1', league_id: 'yahoo-league-1' }],
        error: null,
        accessToken: 'token',
      });

      (getYahooMatchups as jest.Mock).mockResolvedValue({
        matchups: {
          userTeam: { team_id: 'user-team-id', name: 'Yahoo User Team', totalPoints: '120' },
          opponentTeam: { team_id: 'opp-team-id', name: 'Yahoo Opponent Team', totalPoints: '110' },
        },
        error: null,
      });

      (getYahooRoster as jest.Mock).mockResolvedValue({
        players: [
          {
            player_key: 'p1',
            name: 'Player One Jr.',
            display_position: 'QB',
            editorial_team_abbr: 'TEAMC',
            onBench: false,
          },
        ],
        error: null,
      });

      (getYahooPlayerScores as jest.Mock).mockResolvedValue({
        players: [{ player_key: 'p1', totalPoints: 25 }],
        error: null,
      });

      const result = await getTeams();

      expect(result.teams).toBeDefined();
      expect(result.teams![0].players[0].imageUrl).toBe('https://sleepercdn.com/content/nfl/players/thumb/1.jpg');
    });
  });

  describe('getTeams with Ottoneu integration', () => {
    it('builds teams from Ottoneu', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [
          { id: 1, provider: 'ottoneu', provider_user_id: '2514' },
        ],
        error: null,
      });

      const matchupHtml = `
        <div class="team-scores">
          <div class="home-team-details"><a href="#">My Team</a></div>
          <div class="versus-spacer">vs.</div>
          <div class="away-team-details"><a href="#">Opponent</a></div>
        </div>
        <div class="game-page-home-team-name">My Team</div>
        <div class="game-page-away-team-name">Opponent</div>
        <table class="game-details-table"><tbody>
          <tr>
            <td class="player-stat-details game-page-home-team-text player-stat-details-1"></td>
            <td class="home-team-position-player game-page-home-team-text" id="player-bio-1" data-position="FLX" data-player-id="1">
              <span class="player-link-desktop"><a href="#">Player One</a> <span class="smaller">CHI RB</span></span>
            </td>
            <td class="game-page-home-team-text game-page-points player-points-1">5</td>
            <td class="game-details-position"><span class="position">FLX</span></td>
            <td class="game-page-away-team-text game-page-points player-points-2">3</td>
            <td class="away-team-position-player game-page-away-team-text" id="player-bio-2" data-position="SFLX" data-player-id="2">
              <span class="player-link-desktop"><a href="#">Player Two</a> <span class="smaller">BUF WR</span></span>
            </td>
            <td class="player-stat-details game-page-away-team-text player-stat-details-2"></td>
          </tr>
          <tr>
            <td class="player-stat-details game-page-home-team-text player-stat-details-3"></td>
            <td class="home-team-position-player game-page-home-team-text" id="player-bio-3" data-position="Bench" data-player-id="3">
              <span class="player-link-desktop"><a href="#">Bench Guy</a> <span class="smaller">DAL WR</span></span>
            </td>
            <td class="game-page-home-team-text game-page-points player-points-3">0</td>
            <td class="game-details-position"><span class="position">BN</span></td>
            <td class="game-page-away-team-text game-page-points player-points-4">0</td>
            <td class="away-team-position-player game-page-away-team-text" id="player-bio-4" data-position="Bench" data-player-id="4">
              <span class="player-link-desktop"><a href="#">Opp Bench</a> <span class="smaller">NYG RB</span></span>
            </td>
            <td class="player-stat-details game-page-away-team-text player-stat-details-4"></td>
          </tr>
        </tbody></table>
      `;

      const sleeperPlayersData = {
        '1': { full_name: 'Player One', first_name: 'Player', last_name: 'One', position: 'RB' },
        '2': { full_name: 'Player Two', first_name: 'Player', last_name: 'Two', position: 'WR' },
        '3': { full_name: 'Bench Guy', first_name: 'Bench', last_name: 'Guy', position: 'WR' },
        '4': { full_name: 'Opp Bench', first_name: 'Opp', last_name: 'Bench', position: 'RB' },
      };

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(sleeperPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) })
        .mockResolvedValueOnce({ ok: true, text: () => Promise.resolve(matchupHtml) });

      (getOttoneuLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ league_id: '309' }],
        error: null,
      });

      (getOttoneuTeamInfo as jest.Mock).mockResolvedValue({
        teamName: 'My Team',
        teamId: '2514',
        matchup: {
          opponentName: 'Opponent',
          teamScore: 10,
          opponentScore: 20,
          url: '/football/309/game/1',
        },
      });

      const result = await getTeams();
      expect(result.teams).toBeDefined();
      const ottoneuTeams = result.teams!;
      expect(ottoneuTeams).toHaveLength(1);
      expect(ottoneuTeams[0].players).toHaveLength(2);
      expect(ottoneuTeams[0].players[0]).toMatchObject({
        id: '1',
        name: 'Player One',
        position: 'RB',
        realTeam: 'CHI',
        score: 5,
        onBench: false,
      });
      expect(ottoneuTeams[0].players[0].imageUrl).toBe(
        'https://sleepercdn.com/content/nfl/players/thumb/1.jpg'
      );
      expect(ottoneuTeams[0].players[1].onBench).toBe(true);
      expect(ottoneuTeams[0].opponent.players).toHaveLength(2);
      expect(ottoneuTeams[0].players[1].position).toBe('WR');
      expect(ottoneuTeams[0].opponent.players[0]).toMatchObject({
        id: '2',
        name: 'Player Two',
        position: 'WR',
        score: 3,
      });
      expect(ottoneuTeams[0].opponent.players[0].imageUrl).toBe(
        'https://sleepercdn.com/content/nfl/players/thumb/2.jpg'
      );
      expect(ottoneuTeams[0].name).toBe('My Team');
      expect(ottoneuTeams[0].totalScore).toBe(10);
      expect(ottoneuTeams[0].opponent.name).toBe('Opponent');
      expect(ottoneuTeams[0].opponent.totalScore).toBe(20);
    });

    it('attaches a Sleeper-projection-derived projectedPoints, name-matched to the Ottoneu roster', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [{ id: 1, provider: 'ottoneu', provider_user_id: '2514' }],
        error: null,
      });

      const matchupHtml = `
        <div class="team-scores">
          <div class="home-team-details"><a href="#">My Team</a></div>
          <div class="versus-spacer">vs.</div>
          <div class="away-team-details"><a href="#">Opponent</a></div>
        </div>
        <table class="game-details-table"><tbody>
          <tr>
            <td class="player-stat-details game-page-home-team-text player-stat-details-1"></td>
            <td class="home-team-position-player game-page-home-team-text" id="player-bio-1" data-position="FLX" data-player-id="1">
              <span class="player-link-desktop"><a href="#">Player One</a> <span class="smaller">CHI RB</span></span>
            </td>
            <td class="game-page-home-team-text game-page-points player-points-1">5</td>
            <td class="game-details-position"><span class="position">FLX</span></td>
            <td class="game-page-away-team-text game-page-points player-points-2">0</td>
            <td class="away-team-position-player game-page-away-team-text" id="player-bio-2" data-position="FLX" data-player-id="2"></td>
            <td class="player-stat-details game-page-away-team-text player-stat-details-2"></td>
          </tr>
        </tbody></table>
      `;

      const sleeperPlayersData = {
        '1': { full_name: 'Player One', first_name: 'Player', last_name: 'One', position: 'RB' },
      };

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(sleeperPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) })
        .mockResolvedValueOnce({ ok: true, text: () => Promise.resolve(matchupHtml) });

      (getOttoneuLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ league_id: '309' }],
        error: null,
      });
      (getOttoneuTeamInfo as jest.Mock).mockResolvedValue({
        teamName: 'My Team',
        teamId: '2514',
        matchup: {
          opponentName: 'Opponent',
          teamScore: 5,
          opponentScore: 0,
          url: '/football/309/game/1',
        },
      });
      (getWeeklyProjections as jest.Mock).mockResolvedValue({
        projections: [
          { player_id: '1', week: 1, season: '2025', stats: { pts_half_ppr: 9.7 } },
        ],
      });

      const result = await getTeams();

      expect(result.teams).toBeDefined();
      expect(result.teams![0].players[0]).toMatchObject({ id: '1', projectedPoints: 9.7 });
    });

    it('reads Ottoneu leagues with the caller-supplied client (mobile bearer-token requests carry no cookies)', async () => {
      // Mirrors /api/teams/refresh: the mobile app authenticates via
      // `Authorization: Bearer <jwt>` and getTeams() is called with an
      // explicit client + userId instead of relying on the cookie-based
      // default. getOttoneuLeagues must be called with that same client,
      // not a fresh cookie-based one, or the RLS-scoped read silently
      // returns zero rows and the Ottoneu team disappears on mobile.
      const bearerClient: any = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({
          data: [{ id: 1, provider: 'ottoneu', provider_user_id: '2514' }],
          error: null,
        }),
      };

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) })
        .mockResolvedValueOnce({ json: () => Promise.resolve({}) });

      (getOttoneuLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ league_id: '309' }],
        error: null,
      });
      (getOttoneuTeamInfo as jest.Mock).mockResolvedValue({
        teamName: 'My Team',
        teamId: '2514',
      });

      await getTeams(bearerClient, 'user-1');

      expect(getOttoneuLeagues).toHaveBeenCalledWith(1, bearerClient);
      // The cookie-based default client must never be created for this call.
      expect(createClient).not.toHaveBeenCalled();
    });

    it('uses team-scores header when team appears on the away side', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [
          { id: 1, provider: 'ottoneu', provider_user_id: '2514' },
        ],
        error: null,
      });

      const matchupHtml = `
        <div class="team-scores">
          <div class="home-team-details"><a href="#">Opponent</a></div>
          <div class="versus-spacer">vs.</div>
          <div class="away-team-details"><a href="#">My Team</a></div>
        </div>
        <table class="game-details-table"><tbody>
          <tr>
            <td class="player-stat-details game-page-home-team-text player-stat-details-5"></td>
            <td class="home-team-position-player game-page-home-team-text" id="player-bio-5" data-position="QB" data-player-id="5">
              <span class="player-link-desktop"><a href="#">Opp QB</a> <span class="smaller">NYJ QB</span></span>
            </td>
            <td class="game-page-home-team-text game-page-points player-points-5">7.5</td>
            <td class="game-details-position"><span class="position">QB</span></td>
            <td class="game-page-away-team-text game-page-points player-points-6">12.3</td>
            <td class="away-team-position-player game-page-away-team-text" id="player-bio-6" data-position="QB" data-player-id="6">
              <span class="player-link-desktop"><a href="#">User QB</a> <span class="smaller">BUF QB</span></span>
            </td>
            <td class="player-stat-details game-page-away-team-text player-stat-details-6"></td>
          </tr>
        </tbody></table>
      `;

      const sleeperPlayersData = {
        '5': { full_name: 'Opp QB', first_name: 'Opp', last_name: 'QB', position: 'QB' },
        '6': { full_name: 'User QB', first_name: 'User', last_name: 'QB', position: 'QB' },
      } as Record<string, SleeperPlayer>;

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(sleeperPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) })
        .mockResolvedValueOnce({ ok: true, text: () => Promise.resolve(matchupHtml) });

      (getOttoneuLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ league_id: '309' }],
        error: null,
      });

      (getOttoneuTeamInfo as jest.Mock).mockResolvedValue({
        teamName: 'My Team',
        teamId: '2514',
        matchup: {
          opponentName: 'Opponent',
          teamScore: 10,
          opponentScore: 20,
          url: '/football/309/game/1',
        },
      });

      const result = await getTeams();

      expect(result.teams).toBeDefined();
      const teams = result.teams!;
      expect(teams).toHaveLength(1);
      expect(teams[0].players).toHaveLength(1);
      expect(teams[0].players[0]).toMatchObject({
        id: '6',
        name: 'User QB',
        realTeam: 'BUF',
        score: 12.3,
      });
      expect(teams[0].opponent.players).toHaveLength(1);
      expect(teams[0].opponent.players[0]).toMatchObject({
        id: '5',
        name: 'Opp QB',
        score: 7.5,
      });
    });

    it('falls back to the team roster table when there is no active matchup', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [
          { id: 1, provider: 'ottoneu', provider_user_id: '2514' },
        ],
        error: null,
      });

      const rosterHtml = `
        <table class="sortable">
          <thead><tr><th>Player</th><th>POS</th><th>Salary</th><th>Bye</th><th>2025 Pts</th></tr></thead>
          <tbody>
            <tr>
              <td><a href="https://ottoneu.fangraphs.com/football/309/player_card/nfl/7">Roster Guy</a> <span class="smaller">SF WR</span></td>
              <td>WR</td>
              <td>$10</td>
              <td>9</td>
              <td>50.00</td>
            </tr>
          </tbody>
        </table>
      `;

      const sleeperPlayersData = {
        '7': { full_name: 'Roster Guy', first_name: 'Roster', last_name: 'Guy', position: 'WR' },
      } as Record<string, SleeperPlayer>;

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ json: () => Promise.resolve(sleeperPlayersData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) })
        .mockResolvedValueOnce({ ok: true, text: () => Promise.resolve(rosterHtml) });

      (getOttoneuLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ league_id: '309' }],
        error: null,
      });

      (getOttoneuTeamInfo as jest.Mock).mockResolvedValue({
        teamName: 'My Team',
        teamId: '2514',
      });

      const result = await getTeams();

      expect(result.teams).toBeDefined();
      const teams = result.teams!;
      expect(teams).toHaveLength(1);
      expect(teams[0].players).toHaveLength(1);
      expect(teams[0].players[0]).toMatchObject({
        id: '7',
        name: 'Roster Guy',
        position: 'WR',
        realTeam: 'SF',
        score: 0,
        onBench: false,
      });
      expect(teams[0].opponent.players).toHaveLength(0);
    });
  });

  describe('buildEspnTeams', () => {
    it('builds a team with player rosters from the ESPN matchup', async () => {
      (getEspnTeamRows as jest.Mock).mockResolvedValue({
        teams: [{ id: 9, name: 'My ESPN Team', league_id: '999', team_id: '1' }],
        error: null,
      });
      (getEspnLeagues as jest.Mock).mockResolvedValue({
        leagues: [{ league_id: '999', name: 'ESPN Test League', season: '2026', total_rosters: 10 }],
      });
      (getEspnMatchup as jest.Mock).mockResolvedValue({
        matchup: {
          week: 3,
          userTeam: {
            teamId: '1',
            name: 'My ESPN Team',
            totalPoints: 101.5,
            players: [
              { id: '111', name: 'Star Quarterback', position: 'QB', realTeam: 'KC', points: 24.5, onBench: false },
            ],
          },
          opponentTeam: {
            teamId: '2',
            name: 'Rival Team',
            totalPoints: 88.25,
            players: [
              { id: '222', name: 'Bench Guy', position: 'WR', realTeam: 'SF', points: 0, onBench: true },
            ],
          },
        },
      });

      const result = await actions.buildEspnTeams({ id: 42 }, {}, 1);

      expect(getEspnMatchup).toHaveBeenCalledWith(42, '999', '1', 1);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 9,
        name: 'My ESPN Team',
        league: {
          provider: 'espn',
          providerLeagueId: '999',
          name: 'ESPN Test League',
          season: '2026',
          totalRosters: 10,
        },
        totalScore: 101.5,
      });
      expect(result[0].players[0]).toMatchObject({
        id: '111',
        name: 'Star Quarterback',
        position: 'QB',
        realTeam: 'KC',
        score: 24.5,
        onBench: false,
      });
      expect(result[0].opponent).toMatchObject({
        name: 'Rival Team',
        totalScore: 88.25,
      });
      expect(result[0].opponent.players[0]).toMatchObject({
        id: '222',
        name: 'Bench Guy',
        onBench: true,
      });
    });

    it('attaches a Sleeper-projection-derived projectedPoints, name-matched by player name', async () => {
      (getEspnTeamRows as jest.Mock).mockResolvedValue({
        teams: [{ id: 9, name: 'My ESPN Team', league_id: '999', team_id: '1' }],
        error: null,
      });
      (getEspnLeagues as jest.Mock).mockResolvedValue({ leagues: [] });
      (getEspnMatchup as jest.Mock).mockResolvedValue({
        matchup: {
          week: 3,
          userTeam: {
            teamId: '1',
            name: 'My ESPN Team',
            totalPoints: 101.5,
            players: [
              { id: '111', name: 'Star Quarterback', position: 'QB', realTeam: 'KC', points: 24.5, onBench: false },
            ],
          },
          opponentTeam: { teamId: '2', name: 'Rival Team', totalPoints: 0, players: [] },
        },
      });

      const playerNameMap = { 'star quarterback': '1' };
      const sleeperProjectionsByPlayerId = new Map([
        ['1', { player_id: '1', week: 3, season: '2025', stats: { pts_half_ppr: 22.1 } }],
      ]);

      const result = await actions.buildEspnTeams(
        { id: 42 },
        playerNameMap,
        1,
        sleeperProjectionsByPlayerId
      );

      expect(result[0].players[0].projectedPoints).toBe(22.1);
    });

    it('returns no teams when there are no stored ESPN teams', async () => {
      (getEspnTeamRows as jest.Mock).mockResolvedValue({ teams: [], error: null });

      const result = await actions.buildEspnTeams({ id: 42 }, {});

      expect(result).toEqual([]);
    });

    it('skips a team when the matchup fetch errors', async () => {
      (getEspnTeamRows as jest.Mock).mockResolvedValue({
        teams: [{ id: 9, name: 'My ESPN Team', league_id: '999', team_id: '1' }],
        error: null,
      });
      (getEspnLeagues as jest.Mock).mockResolvedValue({ leagues: [] });
      (getEspnMatchup as jest.Mock).mockResolvedValue({ error: 'Failed to fetch matchup from ESPN: unknown error' });

      const result = await actions.buildEspnTeams({ id: 42 }, {});

      expect(result).toEqual([]);
    });
  });

  describe('getTeams execution', () => {
    it('fetches all providers in parallel', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [
          { id: 1, provider: 'sleeper', provider_user_id: 's1' },
          { id: 2, provider: 'yahoo', provider_user_id: 'y1' },
          { id: 3, provider: 'ottoneu', provider_user_id: 'o1' },
          { id: 4, provider: 'espn', provider_user_id: 'e1' },
        ],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) })
        .mockResolvedValueOnce({ json: () => Promise.resolve({}) });

      const builders = await actions.getTeamBuilders();

      const sleeperSpy = jest
        .spyOn(builders, 'buildSleeperTeams')
        .mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve([]), 50))
        );
      const yahooSpy = jest
        .spyOn(builders, 'buildYahooTeams')
        .mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve([]), 50))
        );
      const ottoneuSpy = jest
        .spyOn(builders, 'buildOttoneuTeams')
        .mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve([]), 50))
        );
      const espnSpy = jest
        .spyOn(builders, 'buildEspnTeams')
        .mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve([]), 50))
        );

      const start = Date.now();
      await getTeams();
      const elapsed = Date.now() - start;

      expect(sleeperSpy).toHaveBeenCalled();
      expect(yahooSpy).toHaveBeenCalled();
      expect(ottoneuSpy).toHaveBeenCalled();
      expect(espnSpy).toHaveBeenCalled();
      expect(elapsed).toBeLessThan(120);

      sleeperSpy.mockRestore();
      yahooSpy.mockRestore();
      ottoneuSpy.mockRestore();
      espnSpy.mockRestore();
    });

    it('continues when a provider throws an error', async () => {
      mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
      mockSupabase.eq.mockResolvedValue({
        data: [
          { id: 1, provider: 'sleeper', provider_user_id: 's1' },
          { id: 2, provider: 'yahoo', provider_user_id: 'y1' },
        ],
        error: null,
      });

      (fetch as jest.Mock)
        .mockResolvedValueOnce({ json: () => Promise.resolve({ week: 1 }) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockScoreboard) })
        .mockResolvedValueOnce({ json: () => Promise.resolve({}) });

      const builders = await actions.getTeamBuilders();

      const sleeperSpy = jest
        .spyOn(builders, 'buildSleeperTeams')
        .mockResolvedValue([
          { id: 1, name: 'S', totalScore: 0, players: [], opponent: { name: '', totalScore: 0, players: [] } } as any,
        ]);
      const yahooSpy = jest
        .spyOn(builders, 'buildYahooTeams')
        .mockRejectedValue(new Error('fail'));

      const result = await getTeams();

      expect(result.teams).toHaveLength(1);

      sleeperSpy.mockRestore();
      yahooSpy.mockRestore();
    });
  });
});
