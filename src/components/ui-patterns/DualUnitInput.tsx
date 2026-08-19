import React, { useState } from 'react';
import { InputNumber, Form } from 'antd';

interface DualUnitInputProps {
  primaryLabel: string;
  primaryUnit: string;
  secondaryLabel: string;
  secondaryUnit: string;
  conversionRate: number; // e.g. 1 cay = 7.21 kg -> conversionRate = 7.21
  value?: number; // Stores primary unit value
  onChange?: (val: number | null) => void;
}

export function DualUnitInput({
  primaryLabel,
  primaryUnit,
  secondaryLabel,
  secondaryUnit,
  conversionRate,
  value,
  onChange
}: DualUnitInputProps) {
  const [secondaryValue, setSecondaryValue] = useState<number | null>(
    value ? Number((value * conversionRate).toFixed(2)) : null
  );

  const handlePrimaryChange = (val: number | null) => {
    if (onChange) onChange(val);
    if (val !== null) {
      setSecondaryValue(Number((val * conversionRate).toFixed(2)));
    } else {
      setSecondaryValue(null);
    }
  };

  const handleSecondaryChange = (val: number | null) => {
    setSecondaryValue(val);
    if (val !== null && onChange) {
      onChange(Number((val / conversionRate).toFixed(2)));
    } else if (onChange) {
      onChange(null);
    }
  };

  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
      <Form.Item label={primaryLabel} style={{ marginBottom: 0 }}>
        <InputNumber
          style={{ width: '120px' }}
          value={value}
          onChange={handlePrimaryChange}
          addonAfter={primaryUnit}
          onPressEnter={(e) => {
            // Logic to move to next field if needed (Keyboard Navigation)
            e.preventDefault();
            const formElements = Array.from(document.querySelectorAll('input, button'));
            const index = formElements.indexOf(e.target as HTMLElement);
            if (index > -1 && index + 1 < formElements.length) {
              (formElements[index + 1] as HTMLElement).focus();
            }
          }}
        />
      </Form.Item>
      
      <div style={{ padding: '32px 4px 0', color: '#888' }}>⇌</div>

      <Form.Item label={secondaryLabel} style={{ marginBottom: 0 }}>
        <InputNumber
          style={{ width: '120px' }}
          value={secondaryValue}
          onChange={handleSecondaryChange}
          addonAfter={secondaryUnit}
          className="secondary-input-muted"
        />
      </Form.Item>
    </div>
  );
}
