export const sampleDDL=`CREATE TABLE mes.work_order (
  order_id BIGINT NOT NULL COMMENT '工单编号',
  factory_code VARCHAR(32) NOT NULL COMMENT '工厂编码',
  line_code VARCHAR(32) NOT NULL COMMENT '产线编码',
  plan_qty DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '计划产量',
  PRIMARY KEY (order_id)
) COMMENT='生产工单';

CREATE TABLE mes.output_record (
  record_id BIGINT NOT NULL COMMENT '产出记录编号',
  order_id BIGINT NOT NULL COMMENT '工单编号',
  posting_time DATETIME NOT NULL COMMENT '产出过账时间',
  output_qty DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '产出数量',
  PRIMARY KEY (record_id)
) COMMENT='工单产出记录';`
