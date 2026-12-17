package uz.autodrive.model;

/** Состояние сделки, используемое чистыми правилами переходов. */
public record DealState(String stage, String subStage, String deliveryStep) {}
