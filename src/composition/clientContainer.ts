import { EvaluatePortfolioBreachesUseCase } from '../core/application/EvaluatePortfolioBreachesUseCase';
import {
  FollowWalletUseCase,
  ManageAlertRulesUseCase,
  ManagePositionUseCase,
} from '../core/application/WorkspaceUseCases';
import type {
  BackendGatewayPort,
  ClockPort,
  WorkspaceRepositoryPort,
} from '../core/ports/outbound';

export interface WorkspaceUseCaseBundle {
  managePosition: ManagePositionUseCase;
  followWallet: FollowWalletUseCase;
  manageAlertRules: ManageAlertRulesUseCase;
  breachEvaluator: EvaluatePortfolioBreachesUseCase;
}

export function createWorkspaceUseCases(
  repo: WorkspaceRepositoryPort,
  backend: BackendGatewayPort,
  clock: ClockPort
): WorkspaceUseCaseBundle {
  const managePosition = new ManagePositionUseCase(repo);
  const followWallet = new FollowWalletUseCase(repo, backend, managePosition);
  const manageAlertRules = new ManageAlertRulesUseCase(repo, backend);
  const breachEvaluator = new EvaluatePortfolioBreachesUseCase(clock);

  return {
    managePosition,
    followWallet,
    manageAlertRules,
    breachEvaluator,
  };
}
